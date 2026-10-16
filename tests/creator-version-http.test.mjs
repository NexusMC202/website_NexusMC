import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {build} from 'esbuild';import {Miniflare} from 'miniflare';
test('actual finalize/withdraw HTTP requires client version, fences concurrent commit and keeps audit atomic',async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{throw Error('EGRESS_FORBIDDEN');}});
 try{
 const db=await mf.getD1Database('DB');await db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT); CREATE TABLE launcher_sessions(token_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER); INSERT INTO users VALUES('alice','active'),('bob','active');");
 for(const name of ['0017_control_plane.sql','0030_creator_receipt_binding.sql'])for(const sql of (await readFile('drizzle/'+name,'utf8')).replace(/--[^\n]*/g,'').split(/;\s*(?:\r?\n|$)/).filter(s=>s.trim()))await db.prepare(sql).run();
 await db.prepare("INSERT INTO launcher_sessions VALUES('fixture','alice',?)").bind(Date.now()+600000).run();
 await db.exec("INSERT INTO control_plane_roles VALUES('alice','CREATOR',1); INSERT INTO world_projects VALUES('own','alice','own-world','Fixture',1,1),('foreign','bob','foreign-world','Foreign',1,1)");
 for(const [id,owner,project,revision] of [['one','alice','own',1],['two','alice','own',2],['three','alice','own',3],['foreign','bob','foreign',1]]){
  await db.prepare("INSERT INTO world_submissions(id,project_id,owner_id,revision,state,metadata_json,created_at,updated_at) VALUES(?,?,?,?,'DRAFT','{}',1,1)").bind(id,project,owner,revision).run();
  await db.prepare("INSERT INTO submission_artifacts VALUES(?,?,'CLIENT',?,3,'fixture-sha','NOT_SCANNED',1)").bind('artifact-'+id,id,'object-'+id).run();
 }
 globalThis.versionFixture={DB:db};
 async function load(path){const b=await build({entryPoints:[path],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'fixture',setup(b){b.onResolve({filter:/cloudflare:workers$|^\.\/auth$/},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='cloudflare:workers'?'export const env=globalThis.versionFixture;':'export const authenticatedLauncherUser=async()=>({id:"alice",token_hash:"fixture"});'}));}}]});return import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));}
 const finalize=await load('app/api/v1/submissions/[id]/finalize/route.ts'),withdraw=await load('app/api/v1/submissions/[id]/withdraw/route.ts');
 const request=(version,key)=>new Request('https://fixture.invalid/',{method:'POST',headers:{'idempotency-key':key},body:JSON.stringify(version===undefined?{}:{expectedVersion:version})}),ctx=id=>({params:Promise.resolve({id})});
 assert.equal((await finalize.POST(request(undefined,'missing-version'),ctx('one'))).status,428);assert.equal((await finalize.POST(request(99,'stale-version'),ctx('one'))).status,409);assert.equal((await finalize.POST(request(1,'foreign-version'),ctx('foreign'))).status,404);
 const race=await Promise.all(['finalize-one','finalize-two'].map(key=>finalize.POST(request(1,key),ctx('one'))));assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
 const winner=race[0].status===200?'finalize-one':'finalize-two';assert.equal((await finalize.POST(request(1,winner),ctx('one'))).status,200);assert.equal((await finalize.POST(request(2,winner),ctx('one'))).status,409);
 const saved=await db.prepare("SELECT state,version FROM world_submissions WHERE id='one'").first();assert.deepEqual(saved,{state:'SUBMITTED',version:2});assert.equal((await db.prepare('SELECT count(*) n FROM review_events').first()).n,1);
 await db.exec("CREATE TRIGGER fixture_fail BEFORE INSERT ON control_plane_audit BEGIN SELECT RAISE(ABORT,'PRIVATE_AUDIT_SENTINEL'); END");
 const denied=await withdraw.POST(request(1,'audit-version'),ctx('two'));assert.equal(denied.status,500);assert.equal((await denied.text()).includes('PRIVATE'),false);assert.deepEqual(await db.prepare("SELECT state,version FROM world_submissions WHERE id='two'").first(),{state:'DRAFT',version:1});
 await db.exec('DROP TRIGGER fixture_fail');assert.equal((await withdraw.POST(request(1,'audit-version'),ctx('two'))).status,200);
 globalThis.versionFixture.DB={prepare:sql=>db.prepare(sql),batch:async statements=>{await db.exec('DELETE FROM launcher_sessions');return db.batch(statements);}};
 assert.equal((await withdraw.POST(request(1,'revoke-version'),ctx('three'))).status,409);assert.deepEqual(await db.prepare("SELECT state,version FROM world_submissions WHERE id='three'").first(),{state:'DRAFT',version:1});assert.equal((await db.prepare('SELECT count(*) n FROM review_events').first()).n,2);
 }finally{delete globalThis.versionFixture;await mf.dispose();}
});
