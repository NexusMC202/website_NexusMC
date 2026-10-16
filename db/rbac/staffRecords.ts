import {appendDenial} from './auditChain';
import {contextDigest,liveSubject,matchingRequest,validateContext,type AssuranceContext} from './staffAssurance';
import {digest} from '../support/service';

interface Document {id:string;version:string;content_hash:string;kind:string;project_id:string;role_id:string;status:string;effective_at:number}
export interface ServerQuestionSet {contentHash:string;questions:{id:string;options:string[];correct:string}[]}
/** Private server adapter: answer key never returned by this repository. No production adapter registered. */
export interface QuestionProvider {read(id:string,version:string):Promise<ServerQuestionSet|null>}
export function scoreAnswers(set:ServerQuestionSet,answers:unknown){
 if(!set||!Array.isArray(set.questions)||set.questions.length===0||new Set(set.questions.map(q=>q.id)).size!==set.questions.length||!answers||typeof answers!=='object'||Array.isArray(answers))throw Error('STAFF_ANSWERS_INVALID');
 const values=answers as Record<string,unknown>;
 if(Object.keys(values).length!==set.questions.length)throw Error('STAFF_ANSWERS_INVALID');
 let correct=0;for(const q of set.questions){if(!q||typeof q.id!=='string'||!q.id||!Array.isArray(q.options)||!q.options.length||!q.options.every(x=>typeof x==='string'&&x.length>0)||new Set(q.options).size!==q.options.length||!q.options.includes(q.correct)||!Object.hasOwn(values,q.id)||typeof values[q.id]!=='string'||!q.options.includes(values[q.id] as string))throw Error('STAFF_ANSWERS_INVALID');if(values[q.id]===q.correct)correct++;}
 return {correct,questions:set.questions.length};
}
export function staffRecords(db:D1Database,questions:QuestionProvider|null=null){
 const publicErrors=new Set(['STAFF_ANSWERS_INVALID','STAFF_SUBJECT_MISMATCH','STAFF_DOCUMENT_UNAVAILABLE','STAFF_QUESTION_PROVIDER_UNAVAILABLE','STAFF_DOCUMENT_CHANGED','STAFF_APPROVAL_INVALID','STAFF_REPLAY_CONFLICT','STAFF_APPROVER_INVALID','STAFF_VERSION_CONFLICT','STAFF_APPROVAL_STALE','ASSURANCE_CONTEXT_INVALID','ASSURANCE_SCOPE_INVALID','ASSURANCE_SESSION_INVALID','ASSURANCE_REQUEST_INVALID','SCOPE_INVALID','AUDIT_STORAGE_UNAVAILABLE']);
 const safe=<A extends unknown[],R>(fn:(...a:A)=>Promise<R>)=>async(...a:A)=>{try{return await fn(...a);}catch(e){const message=e instanceof Error?e.message:'';throw Error(publicErrors.has(message)?message:'STAFF_STORAGE_UNAVAILABLE');}};
 async function subjectContext(c:AssuranceContext,sessionId:string){const context=validateContext(c);if(await liveSubject(db,sessionId)!==context.subject)throw Error('STAFF_SUBJECT_MISMATCH');if(!await matchingRequest(db,context))throw Error('ASSURANCE_REQUEST_INVALID');return context;}
 async function document(id:string,version:string,kind:string,c:AssuranceContext){
  const doc=await db.prepare('SELECT * FROM nexus_staff_documents WHERE id=? AND version=?').bind(id,version).first<Document>();
  if(!doc||doc.kind!==kind||doc.project_id!==c.project||doc.role_id!==c.role||doc.status!=='PUBLISHED'||doc.effective_at>Date.now()||!/^[a-f0-9]{64}$/.test(doc.content_hash))throw Error('STAFF_DOCUMENT_UNAVAILABLE');return doc;
 }
 async function audit(c:AssuranceContext,action:string){await appendDenial(db,{actor:c.subject,action,project:c.project,outcome:'DENY',reason:'STAFF_ACTIVATION_DISABLED',requestId:c.requestId,timestamp:Date.now()});}
 const writeGuard=" AND EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.user_id=? AND s.remaining_entries>0 AND s.expires_at>? AND u.status='active') AND EXISTS(SELECT 1 FROM nexus_rbac_assignment_requests WHERE id=? AND request_hash=? AND status='PENDING' AND expires_at>?)";
 async function accept(c:AssuranceContext,sessionId:string,documentId:string,version:string){
  const context=await subjectContext(c,sessionId),doc=await document(documentId,version,'AGREEMENT',context),hash=await contextDigest(context),id=await digest(JSON.stringify([context.subject,doc.id,doc.version,hash]));
  await audit(context,'agreement_acceptance_not_grant');
  // Conditional INSERT rechecks publication/content at write time. No client user/result field.
  await db.prepare("INSERT INTO nexus_staff_acceptances SELECT ?,?,?,?,content_hash,?,'SERVER_SESSION',? FROM nexus_staff_documents WHERE id=? AND version=? AND status='PUBLISHED' AND content_hash=? AND effective_at<=?"+writeGuard+" ON CONFLICT(user_id,document_id,document_version,context_hash) DO NOTHING").bind(id,context.subject,doc.id,doc.version,hash,Date.now(),doc.id,doc.version,doc.content_hash,Date.now(),sessionId,context.subject,Date.now(),context.requestId,context.requestHash,Date.now()).run();
  const saved=await db.prepare('SELECT id FROM nexus_staff_acceptances WHERE id=?').bind(id).first();if(!saved)throw Error('STAFF_DOCUMENT_CHANGED');return {recorded:true,qualified:false};
 }
 async function attempt(c:AssuranceContext,sessionId:string,documentId:string,version:string,answers:unknown){
  const context=await subjectContext(c,sessionId),doc=await document(documentId,version,'KNOWLEDGE',context),set=questions?await questions.read(doc.id,doc.version):null;
  if(!set||set.contentHash!==doc.content_hash)throw Error('STAFF_QUESTION_PROVIDER_UNAVAILABLE');const score=scoreAnswers(set,answers),hash=await contextDigest(context);
  await audit(context,'knowledge_attempt_not_grant');
  const saved=await db.prepare("INSERT INTO nexus_staff_attempts SELECT ?,?,?,?,content_hash,?,?,?,'CHECKED_NOT_QUALIFIED',? FROM nexus_staff_documents WHERE id=? AND version=? AND status='PUBLISHED' AND content_hash=? AND effective_at<=?"+writeGuard+" RETURNING id").bind(crypto.randomUUID(),context.subject,doc.id,doc.version,hash,score.correct,score.questions,Date.now(),doc.id,doc.version,doc.content_hash,Date.now(),sessionId,context.subject,Date.now(),context.requestId,context.requestHash,Date.now()).first();
  if(!saved)throw Error('STAFF_DOCUMENT_CHANGED');return {recorded:true,qualified:false};
 }
 async function proposeApproval(id:string,requestId:string,approver:string,sessionId:string){
  if(!/^[A-Za-z0-9_-]{8,128}$/.test(id))throw Error('STAFF_APPROVAL_INVALID');const actor=await liveSubject(db,sessionId);
  const r=await db.prepare('SELECT * FROM nexus_rbac_assignment_requests WHERE id=? AND initiator_id=? AND status=\'PENDING\' AND expires_at>?').bind(requestId,actor,Date.now()).first<{request_hash:string;project_id:'NEXUS'|'Gearmorph';subject_id:string}>();
  if(!r||actor===approver||r.subject_id===approver)throw Error('STAFF_APPROVAL_INVALID');
  const user=await db.prepare("SELECT id FROM users WHERE id=? AND status='active'").bind(approver).first();if(!user)throw Error('STAFF_APPROVAL_INVALID');
  // Nomination is not authority. No APPROVED state or approver role bypass.
  await appendDenial(db,{actor,action:'approval_nomination',project:r.project_id,outcome:'DENY',reason:'APPROVER_AUTHORITY_UNAVAILABLE',requestId,timestamp:Date.now()});
  const prior=await db.prepare('SELECT request_hash,approver_id,request_id,initiator_id FROM nexus_staff_approval_intents WHERE id=?').bind(id).first<{request_hash:string;approver_id:string;request_id:string;initiator_id:string}>();
  if(prior&&(prior.request_hash!==r.request_hash||prior.approver_id!==approver||prior.request_id!==requestId||prior.initiator_id!==actor))throw Error('STAFF_REPLAY_CONFLICT');
  await db.batch([
   db.prepare("INSERT INTO nexus_staff_approval_intents SELECT ?,id,request_hash,initiator_id,?,project_id,'ASSIGNMENT_REVIEW','PENDING',1,'AUTHORITY_UNAVAILABLE',?,? FROM nexus_rbac_assignment_requests WHERE id=? AND request_hash=? AND status='PENDING' ON CONFLICT(id) DO NOTHING").bind(id,approver,Date.now(),Date.now(),requestId,r.request_hash),
   db.prepare("INSERT INTO nexus_staff_approval_events SELECT ?,id,initiator_id,1,'PENDING',? FROM nexus_staff_approval_intents WHERE id=? AND request_hash=? AND approver_id=? ON CONFLICT(intent_id,version) DO NOTHING").bind(await digest('approval:'+id),Date.now(),id,r.request_hash,approver)
  ]);
  const saved=await db.prepare('SELECT request_hash,approver_id FROM nexus_staff_approval_intents WHERE id=?').bind(id).first<{request_hash:string;approver_id:string}>();if(saved?.request_hash!==r.request_hash||saved.approver_id!==approver)throw Error('STAFF_REPLAY_CONFLICT');return {allowed:false,status:'PENDING'};
 }
 // Rejection-only decision: no guessed approver permission, no writes or grant on any decision.
 async function decideApproval(id:string,version:number,sessionId:string){
  const actor=await liveSubject(db,sessionId);const row=await db.prepare('SELECT * FROM nexus_staff_approval_intents WHERE id=?').bind(id).first<{initiator_id:string;approver_id:string;version:number;status:string;request_id:string;request_hash:string}>();
  if(!row||row.initiator_id===actor||row.approver_id!==actor)throw Error('STAFF_APPROVER_INVALID');
  if(!Number.isSafeInteger(version)||row.version!==version||row.status!=='PENDING')throw Error('STAFF_VERSION_CONFLICT');
  const r=await db.prepare("SELECT request_hash FROM nexus_rbac_assignment_requests WHERE id=? AND status='PENDING' AND expires_at>?").bind(row.request_id,Date.now()).first<{request_hash:string}>();if(r?.request_hash!==row.request_hash)throw Error('STAFF_APPROVAL_STALE');
  const request=await db.prepare('SELECT project_id FROM nexus_rbac_assignment_requests WHERE id=?').bind(row.request_id).first<{project_id:'NEXUS'|'Gearmorph'}>();if(!request||!['NEXUS','Gearmorph'].includes(request.project_id))throw Error('STAFF_APPROVAL_STALE');
  await appendDenial(db,{actor,action:'approval_decision_blocked',project:request.project_id,outcome:'DENY',reason:'APPROVER_AUTHORITY_UNAVAILABLE',requestId:row.request_id,timestamp:Date.now()});
  return {allowed:false,reason:'STAFF_APPROVER_AUTHORITY_UNAVAILABLE'};
 }
 return {accept:safe(accept),attempt:safe(attempt),proposeApproval:safe(proposeApproval),decideApproval:safe(decideApproval)};
}
