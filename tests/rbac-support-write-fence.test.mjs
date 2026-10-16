import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
const b=await build({entryPoints:['db/support/service.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const {support}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
test('real D1 support write fences recheck session, account, deny and role at commit',async()=>{
 let outbound=0;
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{outbound++;throw Error('External forbidden');}});
 try {
 const db=await mf.getD1Database('DB'),now=Date.now();
 await db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT); CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER,remaining_entries INTEGER); CREATE TABLE launcher_sessions(token_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER); INSERT INTO users VALUES('a','active'),('b','active');");
 for(const name of ['0021_nexus_support.sql','0022_rbac_read_boundary.sql'])for(const sql of (await readFile('drizzle/'+name,'utf8')).replace(/--[^\n]*/g,'').split(';').filter(x=>x.trim()))await db.prepare(sql).run();
 await db.prepare('INSERT INTO sessions VALUES(?,?,?,2)').bind('a-session','a',now+60000).run();
 const actor={id:'a',source:'website'},context={userId:'a',sessionKind:'website',sessionKey:'a-session'};
 let beforeBatch=async()=>{};
 const wrapped={prepare:q=>db.prepare(q),batch:async statements=>{await beforeBatch();return db.batch(statements);}};
 const api=support(wrapped,context);
 const t=await api.create(actor,{subject:'Fixture',text:'Initial'},'create-fixture-a');
 const counts=async()=>{const tables=['nexus_support_messages','nexus_support_outbox','nexus_support_audit'];return Promise.all(tables.map(x=>db.prepare(`SELECT count(*) n FROM ${x}`).first().then(x=>x.n)));};
 const original=await counts();
 const attacks=[
  async()=>db.prepare("UPDATE sessions SET expires_at=0").run(),
  async()=>db.prepare("UPDATE users SET status='blocked' WHERE id='a'").run(),
  async()=>db.prepare("INSERT INTO nexus_rbac_denies VALUES('deny','a','NEXUS','ticket.reply',NULL,?,NULL)").bind(now+60000).run(),
  async()=>db.prepare("INSERT INTO nexus_rbac_role_assignments VALUES('role','a','NEXUS','Moderator',?,NULL)").bind(now+60000).run(),
 ];
 for(let i=0;i<attacks.length;i++){
  beforeBatch=attacks[i];
  await assert.rejects(api.message(actor,t.id,{text:'Must not persist',version:1},'attack-fixture-'+i),e=>e.code==='VERSION_CONFLICT');
  assert.deepEqual(await counts(),original);
  assert.equal((await db.prepare('SELECT version FROM nexus_support_tickets WHERE id=?').bind(t.id).first()).version,1);
  await db.prepare('UPDATE sessions SET expires_at=?').bind(now+60000).run();
  await db.exec("UPDATE users SET status='active'; DELETE FROM nexus_rbac_denies; DELETE FROM nexus_rbac_role_assignments");
 }
 beforeBatch=async()=>db.prepare("INSERT INTO nexus_rbac_denies VALUES('deny','a','NEXUS','ticket.close',NULL,?,NULL)").bind(now+60000).run();
 await assert.rejects(api.status(actor,t.id,true,1),e=>e.code==='VERSION_CONFLICT');
 assert.deepEqual(await counts(),original);
 await db.exec('DELETE FROM nexus_rbac_denies');
 beforeBatch=async()=>db.exec('DELETE FROM sessions');
 await assert.rejects(api.create(actor,{subject:'Blocked',text:'Never persist'},'create-fixture-b'));
 assert.equal((await db.prepare('SELECT count(*) n FROM nexus_support_tickets').first()).n,1);
 beforeBatch=async()=>{};
 await db.prepare('INSERT INTO sessions VALUES(?,?,?,2)').bind('a-session','a',now+60000).run();
 // An audit failure rolls back the whole D1 batch, including outbox and version.
 await db.exec("CREATE TRIGGER fixture_audit_failure BEFORE INSERT ON nexus_support_audit WHEN NEW.action='message' BEGIN SELECT RAISE(ABORT,'fixture audit unavailable'); END");
 await assert.rejects(api.message(actor,t.id,{text:'Rollback',version:1},'rollback-message-fixture'));
 assert.deepEqual(await counts(),original);
 assert.equal((await db.prepare('SELECT version FROM nexus_support_tickets WHERE id=?').bind(t.id).first()).version,1);
 await db.exec('DROP TRIGGER fixture_audit_failure');
 for(const version of [undefined,null,0,'1',1.5]){
  await assert.rejects(api.message(actor,t.id,{text:'Invalid',version},'invalid-version-fixture'),e=>e.status===428);
  await assert.rejects(api.status(actor,t.id,true,version),e=>e.status===428);
  assert.deepEqual(await counts(),original);
 }
 const changed=await api.message(actor,t.id,{text:'Valid',version:1},'valid-message-fixture');
 assert.equal((await api.message(actor,t.id,{text:'Valid',version:1},'valid-message-fixture')).id,changed.id);
 assert.deepEqual(await counts(),original.map(x=>x+1));
 await assert.rejects(api.message(actor,t.id,{text:'Changed',version:1},'valid-message-fixture'),e=>e.status===409);
 await assert.rejects(api.message(actor,t.id,{text:'Valid',version:2},'valid-message-fixture'),e=>e.status===409);
 await assert.rejects(api.message(actor,t.id,{text:'Stale',version:1},'stale-message-fixture'),e=>e.status===409);
 assert.deepEqual(await counts(),original.map(x=>x+1));
 await assert.rejects(api.message({id:'b',source:'website'},t.id,{text:'Foreign'},'foreign-fixture'),e=>e.status===404);
 assert.equal(outbound,0);
 } finally {await mf.dispose();}
});
