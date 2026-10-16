import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';

test('real D1 one-time game exchange binds exact issuer and rejects stale state at commit',async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{throw Error('EGRESS_FORBIDDEN');}});
 try {
  const db=await mf.getD1Database('DB');
  await db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT,minecraft_nick TEXT); CREATE TABLE launcher_sessions(token_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER); CREATE TABLE game_login_tickets(ticket_hash TEXT PRIMARY KEY,user_id TEXT,minecraft_nick TEXT,expires_at INTEGER,created_at INTEGER); INSERT INTO users VALUES('alice','active','Alice'),('bob','active','Bob');");
  const migration=(await readFile('drizzle/0028_game_ticket_issuer.sql','utf8')).replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim());
  for(const sql of migration)await db.prepare(sql).run();
  await db.prepare("INSERT INTO launcher_sessions VALUES('a','alice',?),('other','alice',?),('b','bob',?)").bind(Date.now()+600000,Date.now()+600000,Date.now()+600000).run();
  globalThis.ticketFixture={DB:db};
  globalThis.ticketAuth=async r=>{
   const hash=r.headers.get('authorization')?.replace('Bearer ','');
   const row=await db.prepare('SELECT u.*,s.token_hash FROM users u JOIN launcher_sessions s ON s.user_id=u.id WHERE s.token_hash=? AND s.expires_at>? AND u.status=\'active\'').bind(hash??'',Date.now()).first();
   const hook=globalThis.ticketHook;globalThis.ticketHook=null;if(hook)await hook();return row;
  };
  async function load(path){const b=await build({entryPoints:[path],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'isolated',setup(b){b.onResolve({filter:/cloudflare:workers$|db\/auth$|db\/authRateLimit$/},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='cloudflare:workers'?'export const env=globalThis.ticketFixture;':a.path.endsWith('authRateLimit')?'export const guardAuthRequest=async r=>r;':'export const ensureAuthTables=async()=>{};export const authenticatedLauncherUser=r=>globalThis.ticketAuth(r);export const hashLauncherToken=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,"0")).join("");'}));}}]});return import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));}
  const issue=await load('app/api/launcher/game-ticket/route.ts'),verify=await load('app/api/minecraft/game-ticket/verify/route.ts');
  const request=(token,body={})=>new Request('https://fixture.invalid/',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
  const mint=async()=>{const r=await issue.POST(request('a'));assert.equal(r.status,200);return r.json();};
  const consume=(t,token='a',override={})=>verify.POST(request(token,{ticket:t.ticket,minecraftNick:t.minecraftNick,audience:t.audience,operation:t.operation,version:t.version,...override}));
  const issuedAt=Date.now();let t=await mint();assert.ok(t.expiresAt-issuedAt<=121000);assert.ok(t.expiresAt>Date.now());assert.equal((await consume(t,'other')).status,401);assert.equal((await consume(t,'b')).status,401);
  for(const override of [{audience:'wrong'},{operation:'wrong'},{version:2},{minecraftNick:'Bob'}])assert.notEqual((await consume(t,'a',override)).status,200);
  const race=await Promise.all([consume(t),consume(t)]);assert.deepEqual(race.map(r=>r.status).sort(),[200,401]);assert.equal((await consume(t)).status,401);
  assert.equal((await db.prepare('SELECT count(*) n FROM game_ticket_contexts WHERE consumed_at IS NOT NULL').first()).n,1);
  t=await mint();const lostReply=await consume(t);assert.equal(lostReply.status,200); // Drop reply: client cannot infer success, but replay cannot consume twice.
  assert.equal((await consume(t)).status,401);
  assert.equal((await verify.POST(request('a',{ticket:t.ticket,minecraftNick:'Alice'}))).status,400);
  assert.equal((await verify.POST(new Request('https://fixture.invalid/',{method:'POST',body:JSON.stringify({ticket:t.ticket,minecraftNick:'Alice'})}))).status,401);
  const originalDB=globalThis.ticketFixture.DB;globalThis.ticketFixture.DB={prepare(){throw Error('PRIVATE_TOKEN_SESSION_SENTINEL');}};
  const safeError=await consume(t);assert.equal(safeError.status,503);assert.equal((await safeError.text()).includes('PRIVATE'),false);globalThis.ticketFixture.DB=originalDB;
  const concurrentIssue=await Promise.all([mint(),mint()]);assert.equal((await db.prepare('SELECT count(*) n FROM game_login_tickets').first()).n,1);
  const issuedResults=await Promise.all(concurrentIssue.map(x=>consume(x)));assert.equal(issuedResults.filter(r=>r.status===200).length,1);
  t=await mint();globalThis.ticketHook=()=>db.exec("DELETE FROM launcher_sessions WHERE token_hash='a'");assert.equal((await consume(t)).status,401);
  await db.prepare("INSERT INTO launcher_sessions VALUES('a','alice',?)").bind(Date.now()+600000).run();
  t=await mint();globalThis.ticketHook=()=>db.exec("UPDATE users SET status='blocked' WHERE id='alice'");assert.equal((await consume(t)).status,401);
  await db.exec("UPDATE users SET status='active' WHERE id='alice'");
  t=await mint();await db.exec('UPDATE game_login_tickets SET expires_at=0');assert.equal((await consume(t)).status,401);
  t=await mint();await db.exec('DELETE FROM game_ticket_contexts');assert.equal((await consume(t)).status,401);
  t=await mint();await db.exec("UPDATE launcher_sessions SET expires_at=0 WHERE token_hash='a'");assert.equal((await consume(t)).status,401);
  assert.equal((await db.prepare('SELECT count(*) n FROM game_ticket_contexts WHERE consumed_at IS NOT NULL').first()).n,0);
  await assert.rejects(db.prepare("INSERT INTO game_ticket_contexts VALUES('missing','other','nexus-minecraft','game-login',1,NULL)").run(),/FOREIGN KEY/);
  await assert.rejects(db.prepare(migration[0]).run(),/already exists/);
 } finally {delete globalThis.ticketFixture;delete globalThis.ticketAuth;delete globalThis.ticketHook;await mf.dispose();}
});
