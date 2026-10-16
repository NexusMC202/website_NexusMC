import {loadReadGuard} from './helpers/rbac-read-fixture.mjs';
import {localizedSource} from './helpers/localized-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {Miniflare} from 'miniflare';
const compile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const load=s=>import(`data:text/javascript;base64,${Buffer.from(compile(s)).toString('base64')}`);
const kdf=await load(await readFile('db/passwordKdf.ts','utf8'));
const policy=await load(await readFile('db/accountPolicy.ts','utf8'));
const mail=await load(localizedSource(await readFile('db/verificationMailer.ts','utf8')));
test('real auth routes with D1 and isolated mailbox: register, login, restore, revoke, expired code',async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("test")}}'});
 try{
  const DB=await mf.getD1Database('DB');const mailbox=[];
  globalThis.fixtureEnv={DB,PASSWORD_PEPPER:'isolated-test-only',NEXUS_ENVIRONMENT:'staging',EMAIL_DELIVERY:'mock',NEXUS_TESTER_ONLY:'true'};
  globalThis.fixtureKdf=kdf;
  const auth=await load((await readFile('db/auth.ts','utf8')).replace('import { env } from "cloudflare:workers";','const env=globalThis.fixtureEnv;').replace('import { derivePassword, needsPasswordRehash, passwordHashesEqual } from "./passwordKdf";','const {derivePassword,needsPasswordRehash,passwordHashesEqual}=globalThis.fixtureKdf;'));
  await auth.ensureAuthTables();
  await DB.prepare('CREATE TABLE auth_rate_limits(bucket TEXT PRIMARY KEY,hits INTEGER NOT NULL,expires_at INTEGER NOT NULL)').run();
  const migration=await readFile('drizzle/0018_account_foundation.sql','utf8');
  for(const sql of migration.replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim()))await DB.prepare(sql).run();
  for(const sql of (await readFile('drizzle/0019_deferred_game_profile.sql','utf8')).replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim()))await DB.prepare(sql).run();
  const limiter=await load((await readFile('db/authRateLimit.ts','utf8')).replace('import { env } from "cloudflare:workers";','const env=globalThis.fixtureEnv;'));
  globalThis.fixtureDependencies={...mail,...auth,...limiter,...policy,canChangeNickname:async()=>false,verificationMailer:config=>mail.verificationMailer(config,async message=>mailbox.push(message)),allowMinecraftNick:async()=>{},offlineMinecraftUuid:()=> 'test-uuid'};
  async function route(name){
   let source=await readFile(name,'utf8');
   source=source.replace(/import \{([^}]+)\} from ["']([^"']+)["'];/g,(_line,names,path)=>{
    if(path==='cloudflare:workers')return 'const env=globalThis.fixtureEnv;';
    const fields=names.split(',').map(n=>n.trim()).filter(n=>!n.startsWith('type ')).join(',');
    return `const {${fields}}=globalThis.fixtureDependencies;`;
   });
   return load(source);
  }
  const codeRoute=await route('app/api/auth/email/request-code/route.ts');
  const registration=await route('app/api/auth/register/route.ts');
  const setup=await route('app/api/profile/setup/route.ts');
  const webLogin=await route('app/api/auth/login/route.ts');
  const webSession=await route('app/api/auth/session/route.ts');
  const gameTicket=await route('app/api/launcher/game-ticket/route.ts');
  const login=await route('app/api/launcher/auth/login/route.ts');
  const profile=await route('app/api/launcher/profile/route.ts');
  const logout=await route('app/api/launcher/auth/logout/route.ts');
  const request=(path,payload,token,cookie)=>new Request('https://staging.test'+path,{method:payload?'POST':'GET',headers:{'content-type':'application/json','cf-connecting-ip':'192.0.2.33',...(token?{authorization:'Bearer '+token}:{}),...(cookie?{cookie}:{})},...(payload?{body:JSON.stringify(payload)}:{})});
  const deviceId='isolated-device-123456';const email='tester@example.invalid';
  const codeResponse=await codeRoute.POST(request('/code',{email,deviceId,password:'a strong test password'}));
  assert.equal(codeResponse.status,200);const challenge=await codeResponse.json();
  assert.equal('code' in challenge,false);assert.equal(mailbox.length,1);
  assert.equal((await codeRoute.POST(request('/code',{email,deviceId,password:'a strong test password'}))).status,429);
  const fields={email,deviceId,minecraftNick:'Test_Player',displayName:'Тестовый игрок',password:'a strong test password',challengeId:challenge.challengeId,verificationCode:'000000'};
  if(mailbox[0].code==='000000')fields.verificationCode='000001';
  assert.equal((await registration.POST(request('/register',fields))).status,400);
  fields.verificationCode=mailbox[0].code;
  const created=await registration.POST(request('/register',fields));assert.equal(created.status,200);
  assert.match(created.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Lax/);
  let user=await DB.prepare('SELECT * FROM users').first();assert.equal(user.username,null);assert.equal(user.minecraft_nick,'');
  const cookie=created.headers.get('set-cookie').split(';')[0];
  const pending=await setup.GET(request('/setup',null,null,cookie));assert.equal(pending.status,200);assert.equal((await pending.json()).profileCompleted,false);
  assert.equal((await setup.POST(request('/setup',{minecraftNick:'ADMIN'},null,cookie))).status,400);
  const resumed=await webLogin.POST(request('/login',{email,password:fields.password}));assert.equal(resumed.status,200);assert.equal((await resumed.json()).user.profileCompleted,false);
  assert.equal((await setup.POST(request('/setup',{minecraftNick:fields.minecraftNick},null,cookie))).status,200);
  user=await DB.prepare('SELECT * FROM users').first();assert.equal(user.username,'test_player');assert.equal(user.display_name,'Test_Player');assert.notEqual(user.password_hash,fields.password);
  assert.equal((await registration.POST(request('/register',fields))).status,400); // consumed challenge
  const credentials={identifier:'TEST_PLAYER',password:fields.password,deviceId};
  assert.equal((await login.POST(request('/login',{...credentials,password:'wrong'}))).status,401);
  assert.equal((await login.POST(request('/login',credentials))).status,403); // not enrolled
  await DB.prepare('UPDATE users SET tester=1 WHERE id=?').bind(user.id).run();
  const logged=await login.POST(request('/login',credentials));assert.equal(logged.status,200);
  const session=await logged.json();assert.equal(session.user.tester,true);assert.equal(session.user.displayName,'Test_Player');
  assert.equal((await profile.GET(request('/profile',null,session.token))).status,200);
  const out=await logout.POST(new Request('https://staging.test/logout',{method:'POST',headers:{authorization:'Bearer '+session.token,'cf-connecting-ip':'192.0.2.33'}}));assert.equal(out.status,200);
  assert.equal((await profile.GET(request('/profile',null,session.token))).status,401);
  const newEmail='expired@example.invalid';const newDevice='isolated-device-654321';
  const exp=await (await codeRoute.POST(request('/code',{email:newEmail,deviceId:newDevice,password:fields.password}))).json();
  await DB.prepare('UPDATE email_verification_codes SET expires_at=0 WHERE id=?').bind(exp.challengeId).run();
  assert.equal((await registration.POST(request('/register',{...fields,email:newEmail,deviceId:newDevice,minecraftNick:'Other_Player',challengeId:exp.challengeId,verificationCode:mailbox[1].code}))).status,400);

  assert.equal((await codeRoute.POST(request('/code',{email,deviceId:'duplicate-email-device-12345',password:fields.password}))).status,409);
  async function pendingAccount(number){
   const address='pending'+number+'@example.invalid',device='pending-device-12345-'+number;
   const begin=await codeRoute.POST(request('/code',{email:address,deviceId:device,password:fields.password}));assert.equal(begin.status,200);const code=await begin.json();
   const confirmation=await registration.POST(request('/register',{email:address,deviceId:device,password:fields.password,challengeId:code.challengeId,verificationCode:mailbox.at(-1).code}));assert.equal(confirmation.status,200);
   return {cookie:confirmation.headers.get('set-cookie').split(';')[0],email:address,device};
  }
  const a=await pendingAccount(1),b=await pendingAccount(2);
  const sessions=await webSession.GET(request('/session',null,null,a.cookie));assert.equal((await sessions.json()).user.profileCompleted,false);
  const checked=await setup.GET(request('/setup?nick=TEST_PLAYER',null,null,a.cookie));assert.equal((await checked.json()).available,false);
  assert.equal((await setup.POST(request('/setup',{minecraftNick:'TEST_PLAYER'},null,a.cookie))).status,409);
  const claims=await Promise.all([setup.POST(request('/setup',{minecraftNick:'Race_Player'},null,a.cookie)),setup.POST(request('/setup',{minecraftNick:'race_player'},null,b.cookie))]);assert.deepEqual(claims.map(r=>r.status).sort(),[200,409]);
  const count=await DB.prepare("SELECT count(*) AS n FROM users WHERE lower(minecraft_nick)='race_player'").first();assert.equal(count.n,1);
  const loser=claims[0].status===409?a:b;
  const continued=await webLogin.POST(request('/login',{email:loser.email,password:fields.password}));assert.equal(continued.status,200);const resumedCookie=continued.headers.get('set-cookie').split(';')[0];assert.equal((await continued.json()).user.profileCompleted,false);
  assert.equal((await setup.POST(request('/setup',{minecraftNick:'Second_Player'},null,resumedCookie))).status,200);
  assert.equal((await setup.POST(request('/setup',{minecraftNick:'Overwrite_Player'},null,resumedCookie))).status,409);
  const completedSession=await webSession.GET(request('/session',null,null,resumedCookie));assert.equal((await completedSession.json()).user.profileCompleted,true);
  const oldSession=await webSession.GET(request('/session',null,null,cookie));assert.equal((await oldSession.json()).user.minecraftNick,'Test_Player');
  // A malicious pre-profile launcher session still cannot mint a game credential.
  const c=await pendingAccount(3);const incomplete=await DB.prepare('SELECT id FROM users WHERE email=?').bind(c.email).first();const badToken='incomplete-test-token';const tokenHash=await auth.hashLauncherToken(badToken);
  await DB.prepare('UPDATE users SET tester=1 WHERE id=?').bind(incomplete.id).run();
  const accountOnly=await login.POST(request('/login',{identifier:c.email,password:fields.password,deviceId:c.device}));assert.equal(accountOnly.status,200);
  const accountOnlyData=await accountOnly.json();assert.equal(accountOnlyData.user.profileCompleted,false);assert.equal(accountOnlyData.user.minecraftUuid,null);assert.equal(accountOnlyData.user.id,incomplete.id);
  assert.equal((await profile.GET(request('/profile',null,accountOnlyData.token))).status,200);
  assert.equal((await gameTicket.POST(request('/game',{},accountOnlyData.token))).status,409);
  // Support HTTP uses actual account-session verification, not fixture principals.
  for(const sql of (await readFile('drizzle/0021_nexus_support.sql','utf8')).replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim()))await DB.prepare(sql).run();
  for(const sql of (await readFile('drizzle/0022_rbac_read_boundary.sql','utf8')).replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim()))await DB.prepare(sql).run();
  const supportService=await load(await readFile('db/support/service.ts','utf8'));
  Object.assign(globalThis.fixtureDependencies,supportService,await loadReadGuard(supportService,'accountReadGuardError'));globalThis.fixtureEnv.NEXUS_SUPPORT_ENABLED='true';
  const {supportHTTP}=await route('db/support/http.ts');
  const supportCreated=await supportHTTP(new Request('https://staging.test/api/v1/support/tickets',{method:'POST',headers:{Authorization:'Bearer '+accountOnlyData.token,'Content-Type':'application/json','Idempotency-Key':'real-account-support-key'},body:JSON.stringify({subject:'Account only',text:'Profile is not completed'})}));
  assert.equal(supportCreated.status,201);const accountTicket=await supportCreated.json();assert.equal(accountTicket.owner_id,incomplete.id);
  const sameHistory=await supportHTTP(new Request(`https://staging.test/api/v1/support/tickets/${accountTicket.id}/messages`,{headers:{Cookie:c.cookie}}));
  assert.equal(sameHistory.status,200);assert.equal((await sameHistory.json()).messages[0].body,'Profile is not completed');
  await DB.prepare("UPDATE users SET status='disabled' WHERE id=?").bind(incomplete.id).run();
  assert.equal((await supportHTTP(new Request('https://staging.test/api/v1/support/tickets',{headers:{Authorization:'Bearer '+accountOnlyData.token}}))).status,401);
  assert.equal((await login.POST(request('/login',{identifier:c.email,password:fields.password,deviceId:c.device}))).status,403);
  await DB.prepare("UPDATE users SET status='active' WHERE id=?").bind(incomplete.id).run();
  await DB.prepare('INSERT INTO launcher_sessions VALUES (?,?,?,?,?)').bind(tokenHash,incomplete.id,Date.now()+100000,Date.now(),Date.now()).run();
  assert.equal((await gameTicket.POST(request('/game',{},badToken))).status,409);
  // Resend replaces the prior challenge after cooldown, without creating an account.
  const resendEmail='resend@example.invalid',resendDevice='resend-device-123456';
  const first=await (await codeRoute.POST(request('/code',{email:resendEmail,deviceId:resendDevice,password:fields.password}))).json();const firstCode=mailbox.at(-1).code;
  await DB.prepare('UPDATE email_verification_codes SET created_at=? WHERE id=?').bind(Date.now()-61000,first.challengeId).run();
  const second=await (await codeRoute.POST(request('/code',{email:resendEmail,deviceId:resendDevice,password:fields.password}))).json();
  assert.ok(second.challengeId);assert.notEqual(first.challengeId,second.challengeId);
  assert.equal((await registration.POST(request('/register',{email:resendEmail,deviceId:resendDevice,password:fields.password,challengeId:first.challengeId,verificationCode:firstCode}))).status,400);
  assert.equal((await registration.POST(request('/register',{email:resendEmail,deviceId:resendDevice,password:fields.password,challengeId:second.challengeId,verificationCode:mailbox.at(-1).code}))).status,200);
  // Concurrent confirmation consumes one challenge and creates no extra session.
  const raceEmail='registration-race@example.invalid',raceDevice='registration-race-device-123456';
  const raceBegin=await codeRoute.POST(request('/code',{email:raceEmail,deviceId:raceDevice,password:fields.password}));
  assert.equal(raceBegin.status,200);
  const raceChallenge=await raceBegin.json();
  const racePayload={email:raceEmail,deviceId:raceDevice,password:fields.password,challengeId:raceChallenge.challengeId,verificationCode:mailbox.at(-1).code};
  const raceReplies=await Promise.all([registration.POST(request('/register',racePayload)),registration.POST(request('/register',racePayload))]);
  assert.equal(raceReplies.filter(r=>r.status===200).length,1);
  assert.ok(raceReplies.every(r=>[200,400,409].includes(r.status)));
  assert.equal((await DB.prepare('SELECT count(*) n FROM users WHERE email=?').bind(raceEmail).first()).n,1);
  assert.equal((await DB.prepare('SELECT count(*) n FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email=?').bind(raceEmail).first()).n,1);
  assert.equal(await DB.prepare('SELECT id FROM email_verification_codes WHERE id=?').bind(raceChallenge.challengeId).first(),null);
  // An existing populated identity logs in without being sent through setup.
  await DB.prepare("INSERT INTO users(id,email,minecraft_nick,password_hash,password_salt,created_at,username,display_name) SELECT 'legacy-account','legacy@example.invalid','Legacy_Player',password_hash,password_salt,created_at,'legacy_player','Legacy_Player' FROM users WHERE id=?").bind(user.id).run();
  const legacyLogin=await webLogin.POST(request('/login',{email:'legacy@example.invalid',password:fields.password}));assert.equal(legacyLogin.status,200);
  const legacyData=await legacyLogin.json();assert.equal(legacyData.user.profileCompleted,true);assert.equal(legacyData.user.minecraftNick,'Legacy_Player');
 }finally{delete globalThis.fixtureEnv;delete globalThis.fixtureKdf;delete globalThis.fixtureDependencies;await mf.dispose();}
});
