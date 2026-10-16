import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
async function load(path){const b=await build({entryPoints:[path],bundle:true,write:false,format:'esm',platform:'node'});return import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));}
const model=await load('db/rbac/assignmentLifecycle.ts'),{assignmentRequests}=await load('db/rbac/assignmentRequests.ts');
test('exact scope and transition model never authorize activation',()=>{
 const scope={project:'NEXUS',subject:'target',resources:['ticket_1']};
 assert.equal(model.scopeContains(scope,'Gearmorph','target','ticket_1'),false);
 assert.equal(model.scopeContains(scope,'NEXUS','other','ticket_1'),false);
 assert.equal(model.scopeContains(scope,'NEXUS','target','ticket_10'),false);
 for(const resources of [[],['*'],['ticket_1','ticket_1']])assert.throws(()=>model.validateScope({...scope,resources}));
 for(const from of ['REVOKED','EXPIRED','REJECTED','unknown'])for(const to of model.STATES)assert.equal(model.transitionAllowed(from,to),false);
 assert.equal(model.transitionAllowed('PENDING','REJECTED'),true);
 assert.equal(model.transitionAllowed('PENDING','ACTIVE'),true); // abstract arrow, not executor authorization
 const base={actor:'owner',subject:'target',role:'Moderator',permission:'role.assign',scope,now:100,expiresAt:200,sessionExpiresAt:200,active:true,explicitDeny:false};
 assert.equal(model.checkLifecycle(base).allowed,false);
 for(const delta of [{actor:'target'},{permission:'invented'},{role:'unknown'},{explicitDeny:true},{sessionExpiresAt:100},{scope:{...scope,subject:'other'}}])assert.equal(model.checkLifecycle({...base,...delta}).allowed,false);
});
test('real D1 passive intents: auth, CAS, replay, audit outage and event rollback; no grants',async()=>{
 let outbound=0;const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{outbound++;throw Error('External blocked');}});
 try{
  const db=await mf.getD1Database('DB'),now=Date.now();
  await db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT); CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT,remaining_entries INTEGER,expires_at INTEGER);");
  await db.prepare("INSERT INTO users VALUES('owner','active'),('target','active'),('other','active')").run();
  await db.prepare("INSERT INTO sessions VALUES('fixture-session','owner',2,?)").bind(now+600000).run();
  for(const file of ['0022_rbac_read_boundary.sql','0023_rbac_audit_foundation.sql','0024_rbac_assignment_requests.sql'])await db.exec((await readFile('drizzle/'+file,'utf8')).replace(/--[^\n]*/g,'').replace(/\n/g,' '));
  const api=assignmentRequests(db),candidate={id:'request_123',actor:'owner',subject:'target',role:'Moderator',project:'NEXUS',scope:{project:'NEXUS',subject:'target',resources:['ticket_1']},expiresAt:now+300000,reason:'fixture intent'};
  await assert.rejects(api.stage(candidate,'fixture-session'),e=>e.message==='REQUEST_ISSUER_NOT_ELIGIBLE');
  await db.prepare("INSERT INTO nexus_rbac_role_assignments VALUES('fixture-owner','owner','NEXUS','Owner',?,NULL)").bind(now+600000).run();
  const requests=await Promise.all([1,2].map(()=>api.stage(candidate,'fixture-session')));assert.ok(requests.every(x=>x.allowed===false));
  assert.equal((await db.prepare('SELECT count(*) AS n FROM nexus_rbac_assignment_requests').first()).n,1);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM nexus_rbac_assignment_request_events').first()).n,1);
  await assert.rejects(api.stage({...candidate,role:'Administrator'},'fixture-session'),e=>e.message==='REQUEST_REPLAY_CONFLICT');
  await assert.rejects(api.transition(candidate.id,'owner','Gearmorph','target',1,'REJECTED','fixture-session'),e=>e.message==='REQUEST_NOT_FOUND');
  await assert.rejects(api.transition(candidate.id,'owner','NEXUS','target',1,'ACTIVE','fixture-session'),e=>e.message==='REQUEST_TRANSITION_FORBIDDEN');
  await db.prepare('UPDATE nexus_rbac_assignment_requests SET created_at=?,expires_at=? WHERE id=?').bind(now-10000,now-1,candidate.id).run();
  const race=await Promise.allSettled(['REJECTED','EXPIRED'].map(to=>api.transition(candidate.id,'owner','NEXUS','target',1,to,'fixture-session')));
  assert.equal(race.filter(x=>x.status==='fulfilled').length,1);assert.equal(race.find(x=>x.status==='rejected').reason.message,'REQUEST_VERSION_CONFLICT');
  const row=await db.prepare('SELECT status,version FROM nexus_rbac_assignment_requests WHERE id=?').bind(candidate.id).first();assert.equal(row.version,2);
  assert.equal((await api.transition(candidate.id,'owner','NEXUS','target',1,row.status,'fixture-session')).allowed,false);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM nexus_rbac_assignment_request_events').first()).n,2);
  await assert.rejects(db.prepare("DELETE FROM nexus_rbac_assignment_request_events").run());
  await assert.rejects(api.stage({...candidate,id:'request_forged',mfa:true,approvals:['owner']},'fixture-session'),e=>e.message==='REQUEST_INVALID');
  await db.prepare("CREATE TRIGGER fixture_event_failure BEFORE INSERT ON nexus_rbac_assignment_request_events BEGIN SELECT RAISE(ABORT,'fixture failure'); END;").run();
  await assert.rejects(api.stage({...candidate,id:'request_rollback'},'fixture-session'),e=>e.message==='REQUEST_STORAGE_UNAVAILABLE');
  assert.equal((await db.prepare('SELECT count(*) AS n FROM nexus_rbac_assignment_requests').first()).n,1);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM nexus_rbac_assignment_request_events').first()).n,2);
  await db.prepare('DROP TRIGGER fixture_event_failure').run();
  await db.prepare("UPDATE nexus_rbac_role_assignments SET revoked_at=? WHERE id='fixture-owner'").bind(now).run();
  await assert.rejects(api.stage({...candidate,id:'request_revoked'},'fixture-session'),e=>e.message==='REQUEST_ISSUER_NOT_ELIGIBLE');
  await db.prepare("UPDATE nexus_rbac_role_assignments SET revoked_at=NULL,expires_at=0 WHERE id='fixture-owner'").run();
  await assert.rejects(api.stage({...candidate,id:'request_old_role'},'fixture-session'),e=>e.message==='REQUEST_ISSUER_NOT_ELIGIBLE');
  await db.prepare("UPDATE nexus_rbac_role_assignments SET expires_at=? WHERE id='fixture-owner'").bind(now+600000).run();
  // Audit failure: no candidate/event persisted.
  await db.prepare('DROP TABLE nexus_rbac_audit_chain').run();
  await assert.rejects(api.stage({...candidate,id:'request_outage'},'fixture-session'),e=>e.message==='AUDIT_STORAGE_UNAVAILABLE');
  assert.equal((await db.prepare('SELECT count(*) AS n FROM nexus_rbac_assignment_requests').first()).n,1);
  assert.equal((await db.prepare("SELECT count(*) AS n FROM nexus_rbac_role_assignments WHERE user_id='target'").first()).n,0);
  await db.prepare('DROP TABLE nexus_rbac_assignment_request_events').run();
  await db.prepare('DROP TABLE nexus_rbac_assignment_requests').run();
  await assert.rejects(api.stage({...candidate,id:'request_no_schema'},'fixture-session'),e=>e.message==='REQUEST_STORAGE_UNAVAILABLE');
  await db.prepare("UPDATE sessions SET expires_at=0").run();await assert.rejects(api.stage({...candidate,id:'request_expired'},'fixture-session'),e=>e.message==='REQUEST_SESSION_INVALID');
  assert.equal(outbound,0);
 }finally{await mf.dispose();}
});

test('provider errors resembling public codes never disclose arbitrary suffixes',async()=>{
 const db={prepare(){throw Error('REQUEST_SECRET_FIXTURE_ONLY');}};
 await assert.rejects(assignmentRequests(db).stage({id:'request_safe',actor:'owner',subject:'target',role:'Moderator',project:'NEXUS',scope:{project:'NEXUS',subject:'target',resources:['ticket_1']},expiresAt:Date.now()+60000,reason:'fixture'},'fixture-session'),e=>e.message==='REQUEST_STORAGE_UNAVAILABLE');
});
