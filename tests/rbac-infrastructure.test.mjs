import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
async function load(path){const b=await build({entryPoints:[path],bundle:true,write:false,format:'esm',platform:'node'});return import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));}
const {appendDenial,verifyChain,verifyCompleteChain}=await load('db/rbac/auditChain.ts');
const {assignmentPreflight}=await load('db/rbac/assignmentPreflight.ts');
test('assignment preflight cannot issue grants, self-escalate or treat Owner flags as proof',()=>{
 const base={actorId:'owner',actorRole:'Owner',targetId:'staff',targetRole:'Moderator',project:'NEXUS',issuedAt:100,expiresAt:300,now:200};
 assert.equal(assignmentPreflight(base).reason,'VERIFIED_LIFECYCLE_PREREQUISITES_UNAVAILABLE');
 for(const delta of [{targetId:'owner'},{actorRole:'Administrator'},{actorRole:'Owner',targetRole:'Helper'},{project:'other'},{expiresAt:200},{issuedAt:201},{now:NaN}])assert.equal(assignmentPreflight({...base,...delta}).allowed,false);
 assert.equal(assignmentPreflight({...base,mfa:true,agreement:true,knowledgeTest:true}).allowed,false);
 assert.equal(assignmentPreflight({...base,targetRole:'Owner'}).reason,'OWNER_BOOTSTRAP_REQUIRED');
 assert.equal(assignmentPreflight({...base,project:{toString:()=> 'NEXUS'}}).reason,'SCOPE_INVALID');
});
test('real D1 audit sequence, concurrent append, SQL write rejection and checkpoint tamper detection',async()=>{
 let external=0;const mf=new Miniflare({modules:true,d1Databases:['DB'],script:'export default {fetch(){return new Response("fixture")}}',outboundService:()=>{external++;throw Error('External prohibited');}});
 try{
  const db=await mf.getD1Database('DB');await db.exec((await readFile('drizzle/0023_rbac_audit_foundation.sql','utf8')).replace(/--[^\n]*/g,'').replace(/\n/g,' '));
  const make=i=>({actor:'fixture',action:'staff_denied',project:'NEXUS',outcome:'DENY',reason:'UNIMPLEMENTED',requestId:'fixture-'+i,timestamp:100});
  await appendDenial(db,make(0));
  await Promise.all([1,2,3].map(i=>appendDenial(db,make(i))));
  const rows=(await db.prepare('SELECT * FROM nexus_rbac_audit_chain ORDER BY sequence').all()).results;
  assert.equal(rows.length,4);assert.equal(await verifyChain(rows),'UNANCHORED');
  // Fixture witness is kept outside the attacked DB; not a deployed independent sink.
  const checkpoint={sequence:4,hash:rows[3].record_hash};
  assert.equal(await verifyChain(rows,checkpoint),'VERIFIED_TO_CHECKPOINT');
  await verifyCompleteChain(rows,checkpoint);
  await assert.rejects(verifyCompleteChain(rows),e=>e.message==='AUDIT_UNANCHORED');
  await assert.rejects(verifyCompleteChain(rows,{sequence:1,hash:rows[0].record_hash}),e=>e.message==='AUDIT_TAIL_UNANCHORED');
  await assert.rejects(verifyChain([rows[0],rows[0],...rows.slice(2)],checkpoint),e=>e.message==='AUDIT_INTEGRITY_FAILED');
  await assert.rejects(verifyChain([rows[0],...rows.slice(2)],checkpoint),e=>e.message==='AUDIT_INTEGRITY_FAILED');
  await assert.rejects(db.prepare("UPDATE nexus_rbac_audit_chain SET record_json='tampered' WHERE sequence=1").run());
  await assert.rejects(db.prepare('DELETE FROM nexus_rbac_audit_chain WHERE sequence=4').run());
  await assert.rejects(verifyChain(rows.slice(0,3),checkpoint),e=>e.message==='AUDIT_CHECKPOINT_FAILED');
  await assert.rejects(verifyChain([{...rows[0],record_json:'tampered'},...rows.slice(1)],checkpoint),e=>e.message==='AUDIT_INTEGRITY_FAILED');
  await assert.rejects(appendDenial(db,{...make(4),token:'must-not-be-stored'}),e=>e.message==='AUDIT_RECORD_INVALID');
  await assert.rejects(appendDenial({prepare(){throw Error('sensitive-provider-detail');}},make(4)),e=>e.message==='AUDIT_STORAGE_UNAVAILABLE');
  // DB administrator can remove triggers and rewrite a internally valid history.
  await db.exec('DROP TRIGGER rbac_audit_no_delete; DROP TRIGGER rbac_audit_no_update;');
  await db.prepare('DELETE FROM nexus_rbac_audit_chain').run();
  for(let i=0;i<4;i++)await appendDenial(db,{...make(i),reason:'REPLACED'});
  const replaced=(await db.prepare('SELECT * FROM nexus_rbac_audit_chain ORDER BY sequence').all()).results;
  assert.equal(await verifyChain(replaced),'UNANCHORED');
  await assert.rejects(verifyChain(replaced,checkpoint),e=>e.message==='AUDIT_CHECKPOINT_FAILED');
  assert.equal(external,0);
 }finally{await mf.dispose();}
});
