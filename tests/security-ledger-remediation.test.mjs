import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import {readFile} from 'node:fs/promises';import {Miniflare} from 'miniflare';
test('real D1 upload ledger: restart states, references, owner, CAS completion/GC and uncertain delete',async()=>{
 const b=await build({entryPoints:['db/uploadEffects.ts'],bundle:true,write:false,format:'esm',platform:'node'});const api=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{throw Error('Forbidden');}});try{
 const db=await mf.getD1Database('DB');await db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,skin_key TEXT);INSERT INTO users VALUES('a',NULL),('b',NULL);CREATE TABLE figura_avatars(player_uuid TEXT PRIMARY KEY,object_key TEXT);");for(const q of (await readFile('drizzle/0034_upload_effect_ledger.sql','utf8')).split(';').filter(s=>s.trim()))await db.prepare(q).run();let deletes=0;const bucket={delete:async()=>{deletes++;}};
 const e=await api.beginEffect(db,'a','skin','a');assert.equal(await api.collectOrphan(db,bucket,e.id,'a'),false);await api.uploadedEffect(db,e);
 const bind=()=>db.batch([db.prepare('UPDATE users SET skin_key=? WHERE id=? AND '+api.effectFence()).bind(e.key,'a',e.id,e.key),api.bindEffect(db,e)]);
 await bind();await bind();await api.orphanEffect(db,e);assert.equal((await db.prepare('SELECT state FROM upload_effects WHERE id=?').bind(e.id).first()).state,'BOUND');assert.equal(await api.collectOrphan(db,bucket,e.id,'a'),false);
 await db.exec("UPDATE users SET skin_key=NULL");await api.retireUnreferenced(db,'a','skin','a');assert.equal(await api.collectOrphan(db,bucket,e.id,'b'),false);
 // A newly observed reference blocks GC even when the earlier orphan snapshot was correct.
 await db.prepare('UPDATE users SET skin_key=? WHERE id=?').bind(e.key,'b').run();assert.equal(await api.collectOrphan(db,bucket,e.id,'a'),false);await db.exec("UPDATE users SET skin_key=NULL");
 let commitChanges=-1;const racing={delete:async()=>{commitChanges=(await bind())[0].meta.changes;deletes++;}};assert.equal(await api.collectOrphan(db,racing,e.id,'a'),true);assert.equal(commitChanges,0);assert.equal((await db.prepare("SELECT skin_key FROM users WHERE id='a'").first()).skin_key,null);assert.equal(await api.collectOrphan(db,bucket,e.id,'a'),false);
 const unknown=await api.beginEffect(db,'a','skin','a');assert.equal(await api.collectOrphan(db,bucket,unknown.id,'a'),false);
 const failure=await api.beginEffect(db,'a','skin','a');await api.uploadedEffect(db,failure);await api.orphanEffect(db,failure);let calls=0;await assert.rejects(api.collectOrphan(db,{delete:async()=>{calls++;throw Error('fixture delete unknown');}},failure.id,'a'));assert.equal(await api.collectOrphan(db,bucket,failure.id,'a'),false);assert.equal(calls,1);assert.equal(deletes,1);
 }finally{await mf.dispose();}
});
