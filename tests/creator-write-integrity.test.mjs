import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
test('actual creator transaction rejects foreign project and revoked session; concurrent receipt and audit rollback',async()=>{
 let outbound=0;const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{outbound++;throw Error('external forbidden');}});
 try{
 const db=await mf.getD1Database('DB'),now=Date.now();
 await db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT); CREATE TABLE launcher_sessions(token_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER); INSERT INTO users VALUES('alice','active'),('bob','active');");
 for(const sql of (await readFile('drizzle/0017_control_plane.sql','utf8')).split(/;\s*(?:\r?\n|$)/).filter(s=>s.trim()))await db.prepare(sql).run();
 for(const sql of (await readFile('drizzle/0030_creator_receipt_binding.sql','utf8')).replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim()))await db.prepare(sql).run();
 await db.prepare("INSERT INTO launcher_sessions VALUES('fixture-session','alice',?)").bind(now+600000).run();
 await db.exec("INSERT INTO control_plane_roles VALUES('alice','CREATOR',1); INSERT INTO world_projects VALUES('foreign','bob','foreign-world','Foreign',1,1)");
 globalThis.creatorFixture={DB:db};
 const b=await build({entryPoints:['app/api/v1/submissions/route.ts'],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'fixture',setup(b){b.onResolve({filter:/cloudflare:workers$|(?:^|\/)auth$/},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='cloudflare:workers'?'export const env=globalThis.creatorFixture;':'export const authenticatedLauncherUser=async()=>({id:"alice",token_hash:"fixture-session"});'}));}}]});
 const api=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
 const send=(projectId,key)=>api.POST(new Request('https://fixture.invalid/',{method:'POST',headers:{'idempotency-key':key},body:JSON.stringify({projectId,slug:projectId+'-world',title:'Fixture',expectedRevision:0})}));
 const count=async table=>(await db.prepare('SELECT count(*) n FROM '+table).first()).n;
 assert.equal((await send('foreign','foreign-key')).status,409);assert.equal(await count('world_submissions'),0);assert.equal(await count('control_plane_audit'),0);
 assert.deepEqual((await Promise.all([send('own','same-key-1'),send('own','same-key-1')])).map(r=>r.status),[201,201]);assert.equal(await count('world_submissions'),1);assert.equal(await count('control_plane_audit'),1);assert.equal(await count('control_plane_idempotency'),1);
 assert.equal((await send('own','same-key-1')).status,201);assert.equal(await count('world_submissions'),1);
 assert.equal((await send('changed','same-key-1')).status,409);assert.equal(await count('world_submissions'),1);
 await db.exec("UPDATE control_plane_idempotency SET request_hash=NULL WHERE operation='submission:create'");assert.equal((await send('own','same-key-1')).status,409);
 await db.prepare("UPDATE control_plane_idempotency SET request_hash=? WHERE operation='submission:create'").bind(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({projectId:'own',slug:'own-world',title:'Fixture',expectedRevision:0})))),b=>b.toString(16).padStart(2,'0')).join('')).run();
 assert.equal((await send('own','stale-revision')).status,409);assert.equal(await count('world_submissions'),1);assert.equal(await count('control_plane_audit'),1);
 const cb=await build({entryPoints:['db/controlPlane.ts'],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'fixture',setup(b){b.onResolve({filter:/cloudflare:workers$|^\.\/auth$/},a=>({path:a.path,namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='cloudflare:workers'?'export const env=globalThis.creatorFixture;':'export const authenticatedLauncherUser=async()=>({id:"alice",token_hash:"fixture-session"});'}));}}]});
 const cp=await import('data:text/javascript;base64,'+Buffer.from(cb.outputFiles[0].text).toString('base64'));
 const actor=await cp.principal(new Request('https://fixture.invalid/')),row=await db.prepare('SELECT * FROM world_submissions').first();
 await assert.rejects(cp.transitionSubmission(actor,{...row,version:999},'stale-key', 'fixture-rid','WITHDRAWN'),e=>e.code==='SUBMISSION_WRITE_CONFLICT');
 const transitions=await Promise.allSettled([cp.transitionSubmission(actor,row,'transition-one','fixture-rid','WITHDRAWN'),cp.transitionSubmission(actor,row,'transition-two','fixture-rid','WITHDRAWN')]);
 assert.equal(transitions.filter(r=>r.status==='fulfilled').length,1);assert.equal(transitions.filter(r=>r.status==='rejected'&&r.reason.code==='SUBMISSION_WRITE_CONFLICT').length,1);
 assert.equal(await count('review_events'),1);assert.equal((await db.prepare('SELECT version FROM world_submissions').first()).version,2);
 await db.exec("UPDATE world_submissions SET project_id='foreign',owner_id='bob'; INSERT INTO project_collaborators VALUES('foreign','alice','VIEW',1)");
 assert.equal((await cp.ownedSubmission(row.id,'alice')).owner_id,'bob');await assert.rejects(cp.ownedSubmission(row.id,'alice',true),e=>e.code==='SUBMISSION_NOT_FOUND');
 await assert.rejects(cp.transitionSubmission(actor,{...row,version:2},'foreign-transition','fixture-rid','SUBMITTED'),e=>e.code==='SUBMISSION_WRITE_CONFLICT');
 await db.exec("UPDATE world_submissions SET project_id='own',owner_id='alice'");
 await db.exec('DELETE FROM launcher_sessions');assert.equal((await send('revoked','revoked-key')).status,409);assert.equal(await count('world_projects'),2);
 await db.prepare("INSERT INTO launcher_sessions VALUES('fixture-session','alice',?)").bind(now+600000).run();
 await db.exec("CREATE TRIGGER fixture_fail BEFORE INSERT ON control_plane_audit BEGIN SELECT RAISE(ABORT,'private fixture error'); END;");
 const failure=await send('rollback','rollback-key');assert.equal(failure.status,500);assert.equal((await failure.text()).includes('private fixture'),false);assert.equal(await count('world_projects'),2);assert.equal(await count('world_submissions'),1);
 await db.exec('DROP TRIGGER fixture_fail');assert.equal((await send('rollback','rollback-key')).status,201);
 await db.exec("DELETE FROM control_plane_roles");assert.equal((await send('denied','denied-key')).status,403);assert.equal(await count('world_submissions'),2);
 assert.equal(outbound,0);
 }finally{delete globalThis.creatorFixture;await mf.dispose();}
});

