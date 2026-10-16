import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {createHash} from 'node:crypto';import {build} from 'esbuild';import {Miniflare} from 'miniflare';
test('two distinct completions synchronize before commit; one CAS winner, exact replay and durable loser',async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{throw Error('external forbidden');}});
 try{
 const db=await mf.getD1Database('DB');await db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT); CREATE TABLE launcher_sessions(token_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER); INSERT INTO users VALUES('alice','active');");
 for(const sql of (await readFile('drizzle/0017_control_plane.sql','utf8')).split(/;\s*(?:\r?\n|$)/).filter(s=>s.trim()))await db.prepare(sql).run();
 for(const sql of (await readFile('drizzle/0030_creator_receipt_binding.sql','utf8')).replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim()))await db.prepare(sql).run();
 for(const sql of (await readFile('drizzle/0031_multipart_effect_intents.sql','utf8')).replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim()))await db.prepare(sql).run();
 await assert.rejects(db.prepare("ALTER TABLE control_plane_idempotency ADD COLUMN request_hash TEXT").run(),/duplicate column/);
 await assert.rejects(db.batch([db.prepare("INSERT INTO creator_part_effects VALUES('absent',1,'fixture',1,'SENDING','fixture',1)")]),/FOREIGN KEY/);assert.equal((await db.prepare('SELECT count(*) n FROM creator_part_effects').first()).n,0);
 await db.prepare("INSERT INTO launcher_sessions VALUES('fixture-session','alice',?)").bind(Date.now()+600000).run();
 await db.exec("INSERT INTO control_plane_roles VALUES('alice','CREATOR',1); INSERT INTO world_projects VALUES('own','alice','own-world','Fixture',1,1); INSERT INTO world_submissions(id,project_id,owner_id,revision,state,metadata_json,created_at,updated_at) VALUES('submission','own','alice',1,'DRAFT','{}',1,1)");

 const data=new Map([['object-a',new Uint8Array([1,2,3])],['object-b',new Uint8Array([4,5,6])]]);
 for(const [id,key] of [['a','object-a'],['b','object-b']]){
  const sha=createHash('sha256').update(data.get(key)).digest('hex');
  await db.prepare("INSERT INTO artifact_uploads VALUES(?,'submission','alice','CLIENT',?, ?,3,?,'UPLOADING',?,1,NULL)").bind(id,key,'multipart-'+id,sha,Date.now()+600000).run();
  await db.prepare('INSERT INTO artifact_upload_parts VALUES(?,1,?,3,?,1)').bind(id,'etag-'+id,sha).run();
  await db.prepare("INSERT INTO creator_part_effects VALUES(?,1,?,3,'CONFIRMED',?,1)").bind(id,sha,'effect-'+id).run();
 }
 let arrivals=0,release;const barrier=new Promise(resolve=>release=resolve);let enabled=true;const queried=[];
 const bucket={head:async key=>({size:data.get(key).length}),get:async key=>{
  queried.push(key);if(enabled){arrivals++;if(arrivals===2)release();await barrier;}
  return {body:new ReadableStream({start(c){c.enqueue(data.get(key));c.close();}})};
 },resumeMultipartUpload:()=>{throw Error('Already assembled: no external completion allowed');},delete:()=>{throw Error('Delete forbidden');}};
 globalThis.raceFixture={DB:db,ARTIFACTS:bucket};
 const buildResult=await build({entryPoints:['app/api/v1/uploads/[uploadId]/complete/route.ts'],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'fixture',setup(b){b.onResolve({filter:/cloudflare:workers$|^\.\/auth$/},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='cloudflare:workers'?'export const env=globalThis.raceFixture;':'export const authenticatedLauncherUser=async()=>({id:"alice",token_hash:"fixture-session"});'}));}}]});
 const api=await import('data:text/javascript;base64,'+Buffer.from(buildResult.outputFiles[0].text).toString('base64'));
 const request=(id,version=1,key='completion-key-'+id)=>new Request('https://fixture.invalid/',{method:'POST',headers:{'content-type':'application/json','idempotency-key':key},body:JSON.stringify({expectedVersion:version})});
 const call=(id,version=1)=>api.POST(request(id,version),{params:Promise.resolve({uploadId:id})});
 const responses=await Promise.all(['a','b'].map(id=>call(id)));enabled=false;
 assert.equal(arrivals,2);assert.deepEqual(queried.sort(),['object-a','object-b']);assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
 const winner=['a','b'][responses.findIndex(r=>r.status===200)],loser=winner==='a'?'b':'a',value=await responses[['a','b'].indexOf(winner)].json();
 assert.equal((await db.prepare("SELECT version FROM world_submissions WHERE id='submission'").first()).version,2);
 const pointer=await db.prepare('SELECT * FROM submission_artifacts').first();assert.equal(pointer.object_key,'object-'+winner);assert.equal(data.size,2);
 assert.equal((await db.prepare("SELECT count(*) n FROM control_plane_audit WHERE action='upload.completed'").first()).n,1);
 assert.equal((await db.prepare('SELECT count(*) n FROM control_plane_idempotency').first()).n,1);
 assert.equal((await db.prepare('SELECT state FROM artifact_uploads WHERE id=?').bind(loser).first()).state,'UPLOADING');
 assert.equal((await db.prepare('SELECT state FROM creator_complete_effects WHERE upload_id=?').bind(loser).first()).state,'CONFIRMED');
 assert.deepEqual(await (await call(winner)).json(),value);assert.equal((await call(winner,2)).status,409);assert.equal((await call(loser)).status,409);assert.equal((await call(loser,2)).status,409);assert.equal((await api.POST(request(loser,2,'fresh-key'),{params:Promise.resolve({uploadId:loser})})).status,409);
 assert.equal((await db.prepare('SELECT count(*) n FROM submission_artifacts').first()).n,1);
 assert.deepEqual(await db.prepare('SELECT * FROM submission_artifacts').first(),pointer);
 }finally{delete globalThis.raceFixture;await mf.dispose();}
});
