import {appendDenial} from './auditChain';
import {checkLifecycle,validateScope,transitionAllowed,type ExactScope} from './assignmentLifecycle';
import {digest} from '../support/service';
interface Candidate {id:string;actor:string;subject:string;role:string;project:string;scope:ExactScope;expiresAt:number;reason:string}
type Row={id:string;subject_id:string;initiator_id:string;project_id:string;status:string;version:number;request_hash:string;expires_at:number};
/** Internal passive-request repository. No API, effective assignment write,
 * ACTIVE/SUSPENDED/REVOKED execution, or assurance/approval bypass exists.
 */
export function assignmentRequests(db:D1Database){
 async function session(sessionId:string,actor:string){
  const row=await db.prepare("SELECT s.user_id,s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.remaining_entries>0 AND s.expires_at>? AND u.status='active'").bind(sessionId,Date.now()).first<{user_id:string;expires_at:number}>();
  if(!row||row.user_id!==actor)throw Error('REQUEST_SESSION_INVALID');return row;
 }
 async function stage(input:Candidate,sessionId:string){
  if(Object.keys(input).sort().join(',')!=='actor,expiresAt,id,project,reason,role,scope,subject'||!/^[A-Za-z0-9_-]{8,128}$/.test(input.id)||typeof input.reason!=='string'||!input.reason||input.reason.length>500)throw Error('REQUEST_INVALID');
  const authenticated=await session(sessionId,input.actor),scope=validateScope(input.scope),now=Date.now();
  if(scope.project!==input.project)throw Error('PROJECT_SCOPE_MISMATCH');
  const target=await db.prepare("SELECT id FROM users WHERE id=? AND status='active'").bind(input.subject).first();if(!target)throw Error('REQUEST_TARGET_INVALID');
  const denied=await db.prepare("SELECT id FROM nexus_rbac_denies WHERE user_id=? AND project_id=? AND permission_id IN ('role.assign','*') AND revoked_at IS NULL AND expires_at>? AND (resource_id IS NULL OR resource_id=?)").bind(input.actor,input.project,now,input.subject).first();
  const decision=checkLifecycle({actor:input.actor,subject:input.subject,role:input.role,permission:'role.assign',scope,now,expiresAt:input.expiresAt,sessionExpiresAt:authenticated.expires_at,active:true,explicitDeny:!!denied});
  if(decision.reason!=='VERIFIED_ASSURANCE_APPROVAL_AUDIT_UNAVAILABLE')throw Error(decision.reason);
  const owner=await db.prepare("SELECT id FROM nexus_rbac_role_assignments WHERE user_id=? AND project_id=? AND role_id='Owner' AND revoked_at IS NULL AND expires_at>?").bind(input.actor,input.project,now).first();
  if(!owner)throw Error('REQUEST_ISSUER_NOT_ELIGIBLE');
  const requestHash=await digest(JSON.stringify([input.id,input.actor,input.subject,input.role,input.project,scope,input.expiresAt,input.reason]));
  const prior=await db.prepare('SELECT request_hash,status FROM nexus_rbac_assignment_requests WHERE id=?').bind(input.id).first<{request_hash:string;status:string}>();
  if(prior){if(!['PENDING','REJECTED','EXPIRED'].includes(prior.status))throw Error('REQUEST_STATE_INVALID');if(prior.request_hash!==requestHash)throw Error('REQUEST_REPLAY_CONFLICT');return {allowed:false,status:prior.status,id:input.id};}
  // This is a denied activation intent audit, not approval or grant evidence.
  await appendDenial(db,{actor:input.actor,action:'assignment_intent',project:scope.project,outcome:'DENY',reason:decision.reason,requestId:input.id,timestamp:now});
  await db.batch([
   db.prepare("INSERT INTO nexus_rbac_assignment_requests VALUES(?,?,?,?,?,?,?,'PENDING',?,?,?,1,?) ON CONFLICT(id) DO NOTHING").bind(input.id,input.subject,input.actor,input.project,input.role,'1.6.2',JSON.stringify(scope),input.reason,now,input.expiresAt,requestHash),
   db.prepare("INSERT INTO nexus_rbac_assignment_request_events SELECT ?,id,?,NULL,'PENDING',1,? FROM nexus_rbac_assignment_requests WHERE id=? AND request_hash=? ON CONFLICT(request_id,request_version) DO NOTHING").bind(await digest('created:'+input.id),input.actor,now,input.id,requestHash)
  ]);
  const saved=await db.prepare('SELECT request_hash FROM nexus_rbac_assignment_requests WHERE id=?').bind(input.id).first<{request_hash:string}>();if(saved?.request_hash!==requestHash)throw Error('REQUEST_REPLAY_CONFLICT');
  return {allowed:false,status:'PENDING_REVIEW_ONLY',id:input.id};
 }
 async function transition(id:string,actor:string,project:string,subject:string,version:number,to:'REJECTED'|'EXPIRED',sessionId:string){
  await session(sessionId,actor);
  const row=await db.prepare('SELECT * FROM nexus_rbac_assignment_requests WHERE id=? AND initiator_id=? AND project_id=? AND subject_id=?').bind(id,actor,project,subject).first<Row>();
  if(!row)throw Error('REQUEST_NOT_FOUND');
  if(!['PENDING','REJECTED','EXPIRED'].includes(row.status)||!Number.isSafeInteger(row.version)||row.version<1||!Number.isSafeInteger(row.expires_at))throw Error('REQUEST_STATE_INVALID');
  if(row.version===version+1&&row.status===to&&await db.prepare('SELECT id FROM nexus_rbac_assignment_request_events WHERE id=? AND actor_id=?').bind(await digest(`transition:${id}:${version}:${to}`),actor).first())return {allowed:false,status:to,id};
  if(!Number.isSafeInteger(version)||version<1||row.version!==version)throw Error('REQUEST_VERSION_CONFLICT');
  if(!['REJECTED','EXPIRED'].includes(to)||!transitionAllowed(row.status,to))throw Error('REQUEST_TRANSITION_FORBIDDEN');
  const now=Date.now();if(to==='EXPIRED'&&row.expires_at>now)throw Error('REQUEST_NOT_EXPIRED');
  await appendDenial(db,{actor,action:'assignment_intent_transition',project:project as ExactScope['project'],outcome:'DENY',reason:'NO_EFFECTIVE_ASSIGNMENT',requestId:id,timestamp:now});
  const result=await db.batch([
   db.prepare('UPDATE nexus_rbac_assignment_requests SET status=?,version=version+1 WHERE id=? AND version=? AND status=? RETURNING id').bind(to,id,version,row.status),
   db.prepare('INSERT INTO nexus_rbac_assignment_request_events SELECT ?,id,?,?,?,version,? FROM nexus_rbac_assignment_requests WHERE id=? AND version=? AND status=? ON CONFLICT(request_id,request_version) DO NOTHING').bind(await digest(`transition:${id}:${version}:${to}`),actor,row.status,to,now,id,version+1,to)
  ]);
  if(result[0].results.length!==1)throw Error('REQUEST_VERSION_CONFLICT');
  return {allowed:false,status:to,id};
 }
 const safe=<T extends unknown[],R>(fn:(...args:T)=>Promise<R>)=>async(...args:T):Promise<R>=>{
  try{return await fn(...args);}catch(error){
   const message=error instanceof Error?error.message:'';
   if(new Set(['REQUEST_SESSION_INVALID','REQUEST_INVALID','PROJECT_SCOPE_MISMATCH','REQUEST_TARGET_INVALID','REQUEST_ISSUER_NOT_ELIGIBLE','REQUEST_STATE_INVALID','REQUEST_REPLAY_CONFLICT','REQUEST_NOT_FOUND','REQUEST_VERSION_CONFLICT','REQUEST_TRANSITION_FORBIDDEN','REQUEST_NOT_EXPIRED','SUBJECT_INVALID','PERMISSION_INVALID','ROLE_INVALID','SCOPE_INVALID','SUBJECT_SCOPE_MISMATCH','SESSION_INVALID','EXPLICIT_DENY','ASSIGNMENT_EXPIRED','AUDIT_RECORD_INVALID','AUDIT_STORAGE_UNAVAILABLE','AUDIT_APPEND_CONFLICT']).has(message))throw Error(message);
   throw Error('REQUEST_STORAGE_UNAVAILABLE');
  }
 };
 return {stage:safe(stage),transition:safe(transition)};
}
