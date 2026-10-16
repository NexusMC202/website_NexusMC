import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {build} from 'esbuild';import {Miniflare} from 'miniflare';
test('actual read-only operation status binds actor, key, payload and resource; unknown is not success',async()=>{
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
 async function load(path){const b=await build({entryPoints:[path],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'fixture',setup(b){b.onResolve({filter:/cloudflare:workers$|^\.\/auth$/},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='cloudflare:workers'?'export const env=globalThis.versionFixture;':'export const authenticatedLauncherUser=async()=>({id:globalThis.versionFixture.actor??"alice",token_hash:globalThis.versionFixture.session??"fixture"});'}));}}]});return import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));}

 for(const sql of (await readFile('drizzle/0031_multipart_effect_intents.sql','utf8')).split(';').filter(x=>x.trim()))await db.prepare(sql).run();
 const status=await load('app/api/v1/operations/status/route.ts'),create=await load('app/api/v1/submissions/route.ts');
 const raw=JSON.stringify({projectId:'new-project',slug:'new-world',title:'Fixture',expectedRevision:0}),hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))).toString('hex');
 assert.equal((await create.POST(new Request('https://fixture.invalid/',{method:'POST',headers:{'idempotency-key':'create-status-key'},body:raw}))).status,201);
 const query=(operation='create',resource='account',key='create-status-key',payloadHash=hash)=>status.GET(new Request('https://fixture.invalid/?'+new URLSearchParams({operation,resource,key,payloadHash})));
 const reply=await query();assert.equal(reply.status,200);const value=await reply.json();assert.equal(value.state,'CONFIRMED');assert.equal(value.result.projectId,'new-project');
 assert.equal((await query('create','account','unknown-operation')).status,200);assert.equal((await (await query('create','account','unknown-operation')).json()).state,'UNKNOWN');
 assert.equal((await query('create','account','create-status-key','0'.repeat(64))).status,409);
 assert.equal((await status.GET(new Request('https://fixture.invalid/?operation=create&operation=create'))).status,400);
 assert.equal((await query('finalize','foreign')).status,404);
 globalThis.versionFixture.actor='bob';globalThis.versionFixture.session='bob-session';await db.prepare("INSERT INTO launcher_sessions VALUES('bob-session','bob',?)").bind(Date.now()+60000).run();await db.exec("INSERT INTO control_plane_roles VALUES('bob','CREATOR',1)");
 assert.equal((await query('finalize','one')).status,404);assert.equal((await (await query()).json()).state,'UNKNOWN');delete globalThis.versionFixture.actor;delete globalThis.versionFixture.session;
 await db.prepare("INSERT INTO creator_upload_initializations VALUES('alice','one','unknown-init-key',?,'fixture',1,'fixture-upload','fixture-object','fixture-execution',NULL,'UNKNOWN',?,1)").bind(hash,Date.now()+60000).run();
 assert.equal((await (await query('init','one','unknown-init-key')).json()).state,'UNKNOWN');await db.exec("UPDATE creator_upload_initializations SET expires_at=1");assert.equal((await query('init','one','unknown-init-key')).status,410);
 await db.exec("DELETE FROM launcher_sessions WHERE token_hash='fixture'");assert.equal((await query()).status,401);
 }finally{delete globalThis.versionFixture;await mf.dispose();}
});
