import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {build} from 'esbuild';import {Miniflare} from 'miniflare';
async function load(path){const b=await build({entryPoints:[path],bundle:true,write:false,format:'esm',platform:'node'});return import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));}
const {revocationCoordinator}=await load('db/rbac/revocation.ts'),{verifyWitnessedChain}=await load('db/rbac/auditWitness.ts'),{appendDenial}=await load('db/rbac/auditChain.ts');
const {requireOwnTicketPermission}=await load('db/rbac/ticketRead.ts');
test('real isolated D1 revocation: closed authority, atomic rollback, fencing, sessions and no completion claim',async()=>{
 let outbound=0;const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{outbound++;throw Error('blocked');}});
 try{
  const db=await mf.getD1Database('DB'),now=Date.now();
  await db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,status TEXT); CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT,remaining_entries INTEGER,expires_at INTEGER); CREATE TABLE launcher_sessions(token_hash TEXT PRIMARY KEY,user_id TEXT); CREATE TABLE game_login_tickets(ticket_hash TEXT PRIMARY KEY,user_id TEXT); CREATE TABLE nexus_support_staff(user_id TEXT PRIMARY KEY); INSERT INTO users VALUES('issuer','active'),('subject','active'); INSERT INTO launcher_sessions VALUES('fixture','subject'); INSERT INTO game_login_tickets VALUES('fixture','subject'); INSERT INTO nexus_support_staff VALUES('subject');");
  for(const user of ['issuer','subject'])await db.prepare('INSERT INTO sessions VALUES(?,?,2,?)').bind('fixture-'+user,user,now+600000).run();
  for(const file of ['0022_rbac_read_boundary.sql','0023_rbac_audit_foundation.sql','0024_rbac_assignment_requests.sql','0025_rbac_staff_assurance.sql','0026_rbac_revocation_foundation.sql'])await db.exec((await readFile('drizzle/'+file,'utf8')).replace(/--[^\n]*/g,'').replace(/\n/g,' '));
  await db.prepare("INSERT INTO nexus_rbac_role_assignments VALUES('assignment','subject','NEXUS','Moderator',?,NULL)").bind(now+600000).run();
  await db.prepare("INSERT INTO nexus_rbac_assignment_requests VALUES('pending_request','subject','issuer','NEXUS','Moderator','1.6.2','{}','PENDING','fixture',?,?,1,?)").bind(now,now+600000,'a'.repeat(64)).run();
  const input={id:'revoke_fixture',subject:'subject',project:'NEXUS',assignmentId:'assignment',reason:'fixture only'},closed=revocationCoordinator(db);
  await db.prepare("INSERT INTO nexus_rbac_role_assignments VALUES('critical','subject','NEXUS','Owner',?,NULL)").bind(now+600000).run();
  await assert.rejects(closed.prepare(input,'fixture-issuer'),e=>e.message==='REVOCATION_CRITICAL_ACCOUNT');
  await db.prepare("DELETE FROM nexus_rbac_role_assignments WHERE id='critical'").run();
  await Promise.all([1,2].map(()=>closed.prepare(input,'fixture-issuer')));assert.equal((await db.prepare('SELECT count(*) AS n FROM nexus_rbac_revocation_events').first()).n,1);
  assert.equal((await closed.blockLocal(input.id,1,'fixture-issuer')).status,'AUTHORITY_AUDIT_UNAVAILABLE');
  assert.equal((await db.prepare("SELECT status FROM users WHERE id='subject'").first()).status,'active');
  await assert.rejects(closed.prepare({...input,reason:'changed'},'fixture-issuer'),e=>e.message==='REVOCATION_REPLAY_CONFLICT');
  // Test-only authorizer. No actual MFA/audit authority or production trust is claimed.
  const fixture=revocationCoordinator(db,{async authorize(){return true;}});
  const outage=revocationCoordinator(db,{async authorize(){throw Error('fixture_sensitive_provider_error');}});
  await assert.rejects(outage.blockLocal(input.id,1,'fixture-issuer'),e=>e.message==='REVOCATION_STORAGE_UNAVAILABLE');
  const issuerRace=revocationCoordinator(db,{async authorize(){await db.prepare("UPDATE sessions SET expires_at=0 WHERE user_id='issuer'").run();return true;}});
  await assert.rejects(issuerRace.blockLocal(input.id,1,'fixture-issuer'),e=>e.message==='REVOCATION_VERSION_CONFLICT');
  assert.equal((await db.prepare("SELECT status FROM users WHERE id='subject'").first()).status,'active');
  await db.prepare("UPDATE sessions SET expires_at=? WHERE user_id='issuer'").bind(now+600000).run();
  const denyRace=revocationCoordinator(db,{async authorize(){await db.prepare("INSERT INTO nexus_rbac_denies VALUES('fixture-revoke-deny','issuer','NEXUS','role.revoke',NULL,?,NULL)").bind(now+600000).run();return true;}});
  await assert.rejects(denyRace.blockLocal(input.id,1,'fixture-issuer'),e=>e.message==='REVOCATION_VERSION_CONFLICT');
  assert.equal((await db.prepare("SELECT status FROM users WHERE id='subject'").first()).status,'active');
  await db.prepare("DELETE FROM nexus_rbac_denies WHERE id='fixture-revoke-deny'").run();
  await db.prepare("CREATE TRIGGER fixture_fail BEFORE INSERT ON nexus_rbac_revocation_events WHEN NEW.version=2 BEGIN SELECT RAISE(ABORT,'fixture'); END;").run();
  await assert.rejects(fixture.blockLocal(input.id,1,'fixture-issuer'),e=>e.message==='REVOCATION_STORAGE_UNAVAILABLE');
  assert.equal((await db.prepare("SELECT revoked_at FROM nexus_rbac_role_assignments WHERE id='assignment'").first()).revoked_at,null);
  assert.equal((await db.prepare("SELECT status FROM users WHERE id='subject'").first()).status,'active');
  assert.equal((await db.prepare("SELECT count(*) AS n FROM sessions WHERE user_id='subject'").first()).n,1);
  await db.prepare('DROP TRIGGER fixture_fail').run();
  const race=await Promise.allSettled([1,2].map(()=>fixture.blockLocal(input.id,1,'fixture-issuer')));assert.ok(race.some(x=>x.status==='fulfilled'));
  assert.equal((await fixture.blockLocal(input.id,1,'fixture-issuer')).status,'LOCAL_BLOCKED_EXTERNAL_UNCONFIRMED');
  assert.equal((await db.prepare("SELECT status FROM users WHERE id='subject'").first()).status,'blocked');
  for(const table of ['sessions','launcher_sessions','game_login_tickets','nexus_support_staff'])assert.equal((await db.prepare('SELECT count(*) AS n FROM '+table+" WHERE user_id='subject'").first()).n,0);
  assert.equal((await db.prepare("SELECT count(*) AS n FROM nexus_rbac_revocation_dependencies WHERE status='BLOCKED'").first()).n,5);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM nexus_rbac_revocation_events').first()).n,2);
  assert.equal((await db.prepare("SELECT status FROM nexus_rbac_assignment_requests WHERE id='pending_request'").first()).status,'REJECTED');
  assert.equal((await db.prepare("SELECT request_version FROM nexus_rbac_assignment_request_events WHERE request_id='pending_request'").first()).request_version,2);
  await assert.rejects(requireOwnTicketPermission(db,{id:'subject',session_expires_at:now+600000},'ticket.read.own'),e=>e.code==='RBAC_FORBIDDEN'||e.message==='RBAC_FORBIDDEN');
  await assert.rejects(fixture.blockLocal(input.id,99,'fixture-issuer'),e=>e.message==='REVOCATION_VERSION_CONFLICT');
  await assert.rejects(fixture.prepare({...input,id:'wrong_project',project:'Gearmorph'},'fixture-issuer'),e=>e.message==='REVOCATION_NOT_FOUND');
  await db.prepare("UPDATE sessions SET expires_at=0 WHERE user_id='issuer'").run();await assert.rejects(fixture.blockLocal(input.id,1,'fixture-issuer'),e=>e.message==='ASSURANCE_SESSION_INVALID');
  assert.equal(outbound,0);
 }finally{await mf.dispose();}
});
test('independent witness contract detects unanchored, forged, stale, rollback and tail loss; fixture trust only',async()=>{
 const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{throw Error('blocked');}});
 try{
  const db=await mf.getD1Database('DB');await db.exec((await readFile('drizzle/0023_rbac_audit_foundation.sql','utf8')).replace(/--[^\n]*/g,'').replace(/\n/g,' '));
  const head=await appendDenial(db,{actor:'fixture',action:'fixture',project:'NEXUS',outcome:'DENY',reason:'fixture',requestId:'fixture',timestamp:1}),rows=(await db.prepare('SELECT * FROM nexus_rbac_audit_chain ORDER BY sequence').all()).results;
  const c={chainId:'fixture_chain',sequence:head.sequence,hash:head.hash,createdAt:100,version:2,issuer:'fixture-only',proof:'fixture-only-not-a-signature'};
  let highwater=null;const provider={async read(){return {...c};},async verify(x){return x.proof==='fixture-only-not-a-signature';},async advance(x){if(highwater&&(x.version<highwater.version||x.sequence<highwater.sequence||x.createdAt<highwater.createdAt||(x.version===highwater.version&&JSON.stringify(x)!==JSON.stringify(highwater))))return false;highwater={...x};return true;}};
  assert.equal((await verifyWitnessedChain(rows,c.chainId)).reason,'AUDIT_UNANCHORED');
  assert.equal((await verifyWitnessedChain(rows,c.chainId,provider,100,110)).trusted,true);
  c.version=1;assert.equal((await verifyWitnessedChain(rows,c.chainId,provider,100,110)).reason,'AUDIT_WITNESS_ROLLBACK');c.version=2;
  c.createdAt=101;assert.equal((await verifyWitnessedChain(rows,c.chainId,provider,100,110)).reason,'AUDIT_WITNESS_ROLLBACK');c.createdAt=100;
  const restartedProvider={...provider};assert.equal((await verifyWitnessedChain(rows,c.chainId,restartedProvider,100,110)).trusted,true); // shared in-memory fixture high-water, not a durable production store
  c.proof='forged';assert.equal((await verifyWitnessedChain(rows,c.chainId,provider,100,110)).reason,'AUDIT_WITNESS_UNAUTHENTICATED');c.proof='fixture-only-not-a-signature';
  assert.equal((await verifyWitnessedChain(rows,c.chainId,provider,100,201)).reason,'AUDIT_WITNESS_INVALID');
  assert.equal((await verifyWitnessedChain([],c.chainId,provider,100,110)).trusted,false);
  assert.equal((await verifyWitnessedChain([{...rows[0],record_json:'[]'}],c.chainId,provider,100,110)).trusted,false);
 }finally{await mf.dispose();}
});
