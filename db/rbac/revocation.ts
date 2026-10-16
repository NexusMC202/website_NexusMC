import {digest} from '../support/service';
import {liveSubject} from './staffAssurance';
import {ROLE_RANK} from './evaluator';
export interface RevocationIntent {id:string;subject:string;project:'NEXUS'|'Gearmorph';assignmentId:string;reason:string}
interface RequestRow {id:string;subject_id:string;project_id:string;assignment_id:string;initiator_id:string;request_hash:string;status:string;version:number}
/** Future server-only authority: must validate policy, current issuer session, MFA, approval and independent audit.
 * Default is absent. No operational adapter or HTTP endpoint is registered.
 * This operation blocks the whole account locally, not just one project's login; Owner must approve that scope.
 */
export interface OffboardingAuthority {authorize(request:Readonly<RequestRow>,actor:string):Promise<boolean>}
export function revocationCoordinator(db:D1Database,authority:OffboardingAuthority|null=null){
 const codes=new Set(['REVOCATION_INVALID','REVOCATION_CRITICAL_ACCOUNT','REVOCATION_NOT_FOUND','REVOCATION_REPLAY_CONFLICT','REVOCATION_VERSION_CONFLICT','ASSURANCE_SESSION_INVALID']);
 const safe=<A extends unknown[],R>(fn:(...a:A)=>Promise<R>)=>async(...a:A)=>{try{return await fn(...a);}catch(e){const m=e instanceof Error?e.message:'';throw Error(codes.has(m)?m:'REVOCATION_STORAGE_UNAVAILABLE');}};
 async function prepare(input:RevocationIntent,sessionId:string){
  if(!input||Object.keys(input).sort().join(',')!=='assignmentId,id,project,reason,subject'||!/^[A-Za-z0-9_-]{8,128}$/.test(input.id)||!['NEXUS','Gearmorph'].includes(input.project)||typeof input.reason!=='string'||!input.reason||input.reason.length>128)throw Error('REVOCATION_INVALID');
  const actor=await liveSubject(db,sessionId);if(actor===input.subject)throw Error('REVOCATION_INVALID');
  const assignment=await db.prepare('SELECT role_id FROM nexus_rbac_role_assignments WHERE id=? AND user_id=? AND project_id=?').bind(input.assignmentId,input.subject,input.project).first<{role_id:string}>();if(!assignment)throw Error('REVOCATION_NOT_FOUND');
  if(!Object.hasOwn(ROLE_RANK,assignment.role_id))throw Error('REVOCATION_INVALID');
  if(await db.prepare("SELECT id FROM nexus_rbac_role_assignments WHERE user_id=? AND role_id IN ('Owner','Co-owner')").bind(input.subject).first())throw Error('REVOCATION_CRITICAL_ACCOUNT');
  const hash=await digest(JSON.stringify([input.id,input.subject,input.project,input.assignmentId,input.reason,actor]));
  const prior=await db.prepare('SELECT request_hash FROM nexus_rbac_revocations WHERE id=?').bind(input.id).first<{request_hash:string}>();if(prior&&prior.request_hash!==hash)throw Error('REVOCATION_REPLAY_CONFLICT');
  await db.batch([
   db.prepare("INSERT INTO nexus_rbac_revocations VALUES(?,?,?,?,?,?,?, ?,NULL,'PENDING',1,NULL) ON CONFLICT(id) DO NOTHING").bind(input.id,input.subject,input.project,input.assignmentId,actor,input.reason,hash,Date.now()),
   db.prepare("INSERT INTO nexus_rbac_revocation_events SELECT id,1,'PENDING',? FROM nexus_rbac_revocations WHERE id=? AND request_hash=? ON CONFLICT(request_id,version) DO NOTHING").bind(Date.now(),input.id,hash),
   ...['FACTOR_PROVIDER','SERVICE_PRINCIPAL','EXTERNAL_BINDINGS','QUEUES','RESPONSIBILITY_TRANSFER'].map(kind=>db.prepare("INSERT INTO nexus_rbac_revocation_dependencies SELECT id,?,'BLOCKED',1 FROM nexus_rbac_revocations WHERE id=? AND request_hash=? ON CONFLICT(request_id,kind) DO NOTHING").bind(kind,input.id,hash))
  ]);
  const saved=await db.prepare('SELECT request_hash FROM nexus_rbac_revocations WHERE id=?').bind(input.id).first<{request_hash:string}>();if(saved?.request_hash!==hash)throw Error('REVOCATION_REPLAY_CONFLICT');return {allowed:false,status:'PENDING'};
 }
 async function blockLocal(id:string,version:number,sessionId:string){
  const actor=await liveSubject(db,sessionId),row=await db.prepare('SELECT * FROM nexus_rbac_revocations WHERE id=? AND initiator_id=?').bind(id,actor).first<RequestRow>();if(!row)throw Error('REVOCATION_NOT_FOUND');
  if(actor===row.subject_id)throw Error('REVOCATION_INVALID');
  if(!Number.isSafeInteger(version)||version<1||!['PENDING','LOCAL_BLOCKED'].includes(row.status))throw Error('REVOCATION_VERSION_CONFLICT');
  if(!authority||!await authority.authorize(Object.freeze({...row}),actor))return {allowed:false,status:'AUTHORITY_AUDIT_UNAVAILABLE'};
  if(row.status==='LOCAL_BLOCKED'&&row.version===version+1)return {allowed:false,status:'LOCAL_BLOCKED_EXTERNAL_UNCONFIRMED'};
  if(row.version!==version)throw Error('REVOCATION_VERSION_CONFLICT');
  // Every destructive local statement is fenced by the same operation version and receipt.
  // Event insert failure rolls the entire D1 batch back; no privilege is granted anywhere.
  const now=Date.now(),token=crypto.randomUUID(),guard="EXISTS(SELECT 1 FROM nexus_rbac_revocations WHERE id=? AND version=? AND status='LOCAL_BLOCKED' AND execution_token=?)";
  const result=await db.batch([
   db.prepare("UPDATE nexus_rbac_revocations SET status='LOCAL_BLOCKED',version=version+1,execution_token=? WHERE id=? AND version=? AND status='PENDING' AND NOT EXISTS(SELECT 1 FROM nexus_rbac_role_assignments WHERE user_id=? AND role_id IN ('Owner','Co-owner')) AND EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.user_id=? AND s.remaining_entries>0 AND s.expires_at>? AND u.status='active') AND NOT EXISTS(SELECT 1 FROM nexus_rbac_denies d WHERE d.user_id=? AND d.project_id=? AND d.permission_id IN ('role.revoke','*') AND d.revoked_at IS NULL AND d.expires_at>?) RETURNING id").bind(token,id,version,row.subject_id,sessionId,actor,now,actor,row.project_id,now),
   db.prepare('UPDATE users SET status=\'blocked\' WHERE id=? AND '+guard).bind(row.subject_id,id,version+1,token),
   db.prepare('UPDATE nexus_rbac_role_assignments SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL AND '+guard).bind(now,row.subject_id,id,version+1,token),
   ...['sessions','launcher_sessions','game_login_tickets'].map(table=>db.prepare('DELETE FROM '+table+' WHERE user_id=? AND '+guard).bind(row.subject_id,id,version+1,token)),
   db.prepare('DELETE FROM nexus_support_staff WHERE user_id=? AND '+guard).bind(row.subject_id,id,version+1,token),
   db.prepare("INSERT INTO nexus_rbac_assignment_request_events SELECT 'offboard:'||?||':'||id,id,?, 'PENDING','REJECTED',version+1,? FROM nexus_rbac_assignment_requests WHERE status='PENDING' AND (subject_id=? OR initiator_id=?) AND "+guard+" ON CONFLICT(request_id,request_version) DO NOTHING").bind(id,actor,now,row.subject_id,row.subject_id,id,version+1,token),
   db.prepare("UPDATE nexus_rbac_assignment_requests SET status='REJECTED',version=version+1 WHERE status='PENDING' AND (subject_id=? OR initiator_id=?) AND "+guard).bind(row.subject_id,row.subject_id,id,version+1,token),
   db.prepare("INSERT INTO nexus_staff_approval_events SELECT 'offboard:'||?||':'||id,id,?,version+1,'REJECTED',? FROM nexus_staff_approval_intents WHERE status='PENDING' AND (initiator_id=? OR approver_id=?) AND "+guard+" ON CONFLICT(intent_id,version) DO NOTHING").bind(id,actor,now,row.subject_id,row.subject_id,id,version+1,token),
   db.prepare("UPDATE nexus_staff_approval_intents SET status='REJECTED',version=version+1,updated_at=? WHERE status='PENDING' AND (initiator_id=? OR approver_id=?) AND "+guard).bind(now,row.subject_id,row.subject_id,id,version+1,token),
   db.prepare("INSERT INTO nexus_rbac_revocation_events SELECT id,version,'LOCAL_BLOCKED',? FROM nexus_rbac_revocations WHERE id=? AND version=? AND status='LOCAL_BLOCKED' AND execution_token=? ON CONFLICT(request_id,version) DO NOTHING").bind(now,id,version+1,token)
  ]);
  if(result[0].results.length!==1)throw Error('REVOCATION_VERSION_CONFLICT');return {allowed:false,status:'LOCAL_BLOCKED_EXTERNAL_UNCONFIRMED'};
 }
 return {prepare:safe(prepare),blockLocal:safe(blockLocal)};
}
