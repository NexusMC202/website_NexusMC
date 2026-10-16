import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare} from 'miniflare';
// Narrow local SQL fixture parser; this is not Wrangler's migration ledger.
function statements(source){
 let rest=source.replace(/--[^\n]*/g,'').trim();const result=[];
 while(rest){const end=/^CREATE TRIGGER\b/i.test(rest)?rest.indexOf('END;')+3:rest.indexOf(';');if(end<0)throw Error('Incomplete local migration');result.push(rest.slice(0,end));rest=rest.slice(end+1).trim();}
 return result;
}
test('all RBAC migrations on isolated D1 preserve old rows, enforce FK and fail repeated SQL atomically',async()=>{
 let outbound=0;const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{outbound++;throw Error('External forbidden');}});
 try{
 const db=await mf.getD1Database('DB');
 await db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT,is_admin INTEGER); CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT); INSERT INTO users VALUES('legacy','active',1); INSERT INTO sessions VALUES('fixture','legacy');");
 const old=await db.prepare('SELECT * FROM users').all(),sessions=await db.prepare('SELECT * FROM sessions').all();
 const scripts=[];
 for(const name of ['0022_rbac_read_boundary.sql','0023_rbac_audit_foundation.sql','0024_rbac_assignment_requests.sql','0025_rbac_staff_assurance.sql','0026_rbac_revocation_foundation.sql']){
  const sql=statements(await readFile('drizzle/'+name,'utf8'));scripts.push(sql);await db.batch(sql.map(s=>db.prepare(s)));
 }
 assert.deepEqual((await db.prepare('SELECT * FROM users').all()).results,old.results);
 assert.deepEqual((await db.prepare('SELECT * FROM sessions').all()).results,sessions.results);
 assert.equal((await db.prepare('SELECT count(*) n FROM nexus_rbac_role_assignments').first()).n,0);
 const schema=await db.prepare("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all();
 for(const sql of scripts)await assert.rejects(db.batch(sql.map(s=>db.prepare(s))));
 assert.deepEqual((await db.prepare("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all()).results,schema.results);
 await assert.rejects(db.prepare("INSERT INTO nexus_rbac_role_assignments VALUES('orphan','missing','NEXUS','Moderator',100,NULL)").run());
 await assert.rejects(db.prepare("INSERT INTO nexus_rbac_role_assignments VALUES('wrong-project','legacy','Unknown','Moderator',100,NULL)").run());
 assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 assert.ok(schema.results.some(r=>r.type==='index'&&r.name==='rbac_roles_user_project'));
 assert.ok(schema.results.some(r=>r.type==='trigger'&&r.name==='revocation_event_delete'));
 assert.equal(outbound,0);
 }finally{await mf.dispose();}
});
