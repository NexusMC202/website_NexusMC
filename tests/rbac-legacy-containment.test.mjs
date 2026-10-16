import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {build} from 'esbuild';import {Miniflare} from 'miniflare';
async function route(path){const b=await build({entryPoints:[path],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'local-fixture',setup(b){b.onResolve({filter:/cloudflare:workers$|db\/auth$|db\/authRateLimit$|db\/minecraftServer$|db\/buildAccess$/},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='cloudflare:workers'?'export const env=globalThis.legacyFixture;':a.path.endsWith('buildAccess')?'export const listBuildAccess=async()=>[{build_id:"main",mode:"CLOSED",message:"fixture",updated_at:1},{build_id:"building",mode:"OPEN",message:"",updated_at:1}];':a.path.endsWith('authRateLimit')?'export const guardAuthRequest=async(r)=>r;':a.path.endsWith('minecraftServer')?'export const offlineMinecraftUuid=()=>"fixture-uuid"; export const allowMinecraftNick=async()=>{throw Error("External side effect reached")};':'export const ensureAuthTables=async()=>{}; export const authenticatedLauncherUser=(r)=>globalThis.legacyAuth(r); export const authenticatedUser=authenticatedLauncherUser; export const readSessionId=()=>"fixture-web"; export const recordUserActivity=async()=>{}; export const hashLauncherToken=async()=>"fixture-ticket-hash";'}));}}]});return import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));}
test('actual legacy admin handlers reject forged staff claims before any side effect',async()=>{
 for(const name of ['accounts','launcher-builds']){const api=await route('app/api/admin/'+name+'/route.ts');for(const method of ['GET','PATCH'])assert.equal((await api[method](new Request('https://fixture.invalid/',{method,headers:{'x-role':'Owner','x-is-admin':'1'}}))).status,403);}
 globalThis.legacyAuth=async()=>({id:'fixture',is_admin:1,is_technical_admin:1});
 const buildAccess=await route('app/api/launcher/build-access/route.ts');const access=await (await buildAccess.GET(new Request('https://fixture.invalid/'))).json();assert.equal(access.technicalAccess,false);assert.equal(access.builds.main.allowed,false);assert.equal(access.builds.building.allowed,true);delete globalThis.legacyAuth;
 const cp=await route('db/controlPlane.ts');
 for(const capability of ['review:read','review:decide','staging:publish'])assert.throws(()=>cp.requireCapability({id:'fixture',roles:['ADMIN'],capabilities:[capability]},capability),e=>e.code==='RBAC_STAFF_DISABLED');
});
test('real D1 game ticket write fence rejects block/revoke after authentication; normal issuance and blocked verification',async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{throw Error('external blocked');}});
 try{
  const db=await mf.getD1Database('DB'),now=Date.now();globalThis.legacyFixture={DB:db};
  await db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT,minecraft_nick TEXT); CREATE TABLE launcher_sessions(token_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER); CREATE TABLE game_login_tickets(ticket_hash TEXT PRIMARY KEY,user_id TEXT,minecraft_nick TEXT,expires_at INTEGER,created_at INTEGER); INSERT INTO users VALUES('fixture-user','active','FixtureNick');");
  await db.prepare('INSERT INTO launcher_sessions VALUES(?,?,?)').bind('fixture-launcher','fixture-user',now+600000).run();
  for(const sql of (await readFile('drizzle/0028_game_ticket_issuer.sql','utf8')).replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim()))await db.prepare(sql).run();
  const cached={id:'fixture-user',minecraft_nick:'FixtureNick',token_hash:'fixture-launcher',is_admin:1};globalThis.legacyAuth=async()=>cached;
  const issue=await route('app/api/launcher/game-ticket/route.ts'),verify=await route('app/api/minecraft/game-ticket/verify/route.ts');
  const req=()=>new Request('https://fixture.invalid/',{method:'POST',body:JSON.stringify({ticket:'a'.repeat(64),minecraftNick:'FixtureNick',audience:'nexus-minecraft',operation:'game-login',version:1}),headers:{'content-type':'application/json'}});
  assert.equal((await issue.POST(req())).status,200);assert.equal((await verify.POST(req())).status,200);
  globalThis.legacyAuth=async()=>{await db.prepare("UPDATE users SET status='blocked' WHERE id='fixture-user'").run();return cached;};
  assert.equal((await issue.POST(req())).status,401);assert.equal((await verify.POST(req())).status,401);
  await db.exec("ALTER TABLE users ADD COLUMN username TEXT; ALTER TABLE users ADD COLUMN display_name TEXT; ALTER TABLE users ADD COLUMN minecraft_uuid TEXT; ALTER TABLE users ADD COLUMN updated_at INTEGER; CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT,remaining_entries INTEGER,expires_at INTEGER);");
  await db.prepare("INSERT INTO sessions VALUES('fixture-web','fixture-user',2,?)").bind(now+600000).run();
  await db.prepare("UPDATE users SET status='active',minecraft_nick='' WHERE id='fixture-user'").run();
  globalThis.legacyAuth=async()=>{await db.prepare("UPDATE users SET status='blocked' WHERE id='fixture-user'").run();return {...cached,minecraft_nick:'',email:'fixture@example.test'};};
  const setup=await route('app/api/profile/setup/route.ts');
  assert.equal((await setup.POST(new Request('https://fixture.invalid/',{method:'POST',body:JSON.stringify({minecraftNick:'NewFixture'})}))).status,409);
  assert.equal((await db.prepare("SELECT minecraft_nick FROM users WHERE id='fixture-user'").first()).minecraft_nick,'');
  assert.equal((await db.prepare('SELECT count(*) AS n FROM game_login_tickets').first()).n,1);
  await db.prepare("UPDATE users SET status='active' WHERE id='fixture-user'").run();
  globalThis.legacyAuth=async()=>{await db.prepare('DELETE FROM launcher_sessions').run();return cached;};
  assert.equal((await issue.POST(req())).status,401);assert.equal((await verify.POST(req())).status,401);
 }finally{delete globalThis.legacyFixture;delete globalThis.legacyAuth;await mf.dispose();}
});
test('actual Worker Figura consumer rejects blocked UUID and existing avatar session',async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{throw Error('external blocked');}});
 try{
  const db=await mf.getD1Database('DB'),uuid='11111111-1111-4111-8111-111111111111';
  await db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT,minecraft_uuid TEXT); CREATE TABLE figura_sessions(token_hash TEXT PRIMARY KEY,player_uuid TEXT,expires_at INTEGER,created_at INTEGER);");
  await db.prepare("INSERT INTO users VALUES('fixture','active',?)").bind(uuid).run();
  const b=await build({entryPoints:['worker/index.ts'],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'no-app',setup(b){b.onResolve({filter:/^vinext\//},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export default {fetch:async()=>new Response("fixture")}; export const handleImageOptimization=async()=>new Response("fixture"),DEFAULT_DEVICE_SIZES=[],DEFAULT_IMAGE_SIZES=[];'}));}}]});
  const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
  const env={DB:db,FIGURA_BRIDGE_SECRET:'fixture-only-local-key'},ctx={waitUntil(){}};
  const mint=()=>worker.fetch(new Request('https://fixture.invalid/api/figura/session',{method:'POST',headers:{'x-nexus-bridge-token':'fixture-only-local-key'},body:JSON.stringify({uuid})}),env,ctx);
  const issued=await mint();assert.equal(issued.status,200);const {token}=await issued.json();
  const read=()=>worker.fetch(new Request('https://fixture.invalid/api/figura/limits',{headers:{token}}),env,ctx);
  assert.equal((await read()).status,200);
  await db.exec("CREATE TABLE figura_avatars(player_uuid TEXT PRIMARY KEY,object_key TEXT,sha256 TEXT,equipped INTEGER,updated_at INTEGER)");
  await db.prepare("INSERT INTO figura_avatars VALUES(?,'original-avatar','original-hash',1,1)").bind(uuid).run();
  await db.exec('ALTER TABLE users ADD COLUMN skin_key TEXT');for(const q of (await readFile('drizzle/0034_upload_effect_ledger.sql','utf8')).split(';').filter(s=>s.trim()))await db.prepare(q).run();
  const objects=new Map([['original-avatar',new Uint8Array([1])]]);env.SKINS={put:async(key,bytes)=>{objects.set(key,bytes);await db.exec("UPDATE users SET status='blocked'");},delete:async()=>{throw Error('Unexpected external delete');}};
  const upload=()=>worker.fetch(new Request('https://fixture.invalid/api/figura/avatar',{method:'PUT',headers:{token},body:new Uint8Array([2])}),env,ctx);
  assert.equal((await upload()).status,401);assert.equal((await db.prepare('SELECT object_key FROM figura_avatars').first()).object_key,'original-avatar');assert.deepEqual(objects.get('original-avatar'),new Uint8Array([1]));
  await db.exec("UPDATE users SET status='active'");env.SKINS.put=async(key,bytes)=>objects.set(key,bytes);assert.equal((await upload()).status,200);
  const saved=(await db.prepare('SELECT object_key FROM figura_avatars').first()).object_key;assert.ok(saved.startsWith('figura/avatars/'+uuid+'/'));assert.notEqual(saved,'original-avatar');assert.deepEqual(objects.get('original-avatar'),new Uint8Array([1]));

  await db.prepare("UPDATE users SET status='blocked'").run();assert.equal((await read()).status,401);assert.equal((await mint()).status,401);
 }finally{await mf.dispose();}
});
