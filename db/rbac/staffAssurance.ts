import {validateScope,type ExactScope} from './assignmentLifecycle';
import {digest} from '../support/service';
import {ROLE_RANK} from './evaluator';

export interface AssuranceContext {subject:string;project:ExactScope['project'];role:string;action:'role.assign';requestId:string;requestHash:string;scope:ExactScope;policyVersion:'1.6.2'}
export interface FactorEvidence {subject:string;contextHash:string;sessionId:string;mechanism:string;verifiedAt:number;expiresAt:number;revokedAt:number|null}
/** Server-injected adapter only. No operational implementation exists. Never accept HTTP factor claims. */
export interface FactorVerifier {read(kind:'MFA'|'REAUTH',contextHash:string,subject:string,sessionId:string):Promise<FactorEvidence|null>}
export function validateContext(value:AssuranceContext):AssuranceContext {
 if(!value||Object.keys(value).sort().join(',')!=='action,policyVersion,project,requestHash,requestId,role,scope,subject'||value.action!=='role.assign'||value.policyVersion!=='1.6.2'||!Object.hasOwn(ROLE_RANK,value.role)||['Helper','Owner'].includes(value.role)||!/^[A-Za-z0-9_-]{8,128}$/.test(value.requestId)||!/^[a-f0-9]{64}$/.test(value.requestHash))throw Error('ASSURANCE_CONTEXT_INVALID');
 const scope=validateScope(value.scope);if(scope.project!==value.project||scope.subject!==value.subject)throw Error('ASSURANCE_SCOPE_INVALID');return {...value,scope};
}
export async function contextDigest(context:AssuranceContext){const c=validateContext(context);return digest(JSON.stringify([c.subject,c.project,c.role,c.action,c.requestId,c.requestHash,c.scope,c.policyVersion]));}
export async function liveSubject(db:D1Database,sessionId:string){
 const s=await db.prepare("SELECT s.user_id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.remaining_entries>0 AND s.expires_at>? AND u.status='active'").bind(sessionId,Date.now()).first<{user_id:string}>();
 if(!s)throw Error('ASSURANCE_SESSION_INVALID');return s.user_id;
}
export async function matchingRequest(db:D1Database,c:AssuranceContext){
 const request=await db.prepare('SELECT request_hash,subject_id,role_id,project_id,scope_json,policy_version,status,expires_at FROM nexus_rbac_assignment_requests WHERE id=?').bind(c.requestId).first<{request_hash:string;subject_id:string;role_id:string;project_id:string;scope_json:string;policy_version:string;status:string;expires_at:number}>();
 return !!request&&request.request_hash===c.requestHash&&request.subject_id===c.subject&&request.role_id===c.role&&request.project_id===c.project&&request.policy_version===c.policyVersion&&request.scope_json===JSON.stringify(c.scope)&&request.status==='PENDING'&&Number.isSafeInteger(request.expires_at)&&request.expires_at>Date.now();
}
export function validFactor(e:FactorEvidence|null,subject:string,hash:string,sessionId:string,now:number,freshness:number|null){
 return !!e&&typeof freshness==='number'&&Number.isSafeInteger(freshness)&&freshness>0&&e.subject===subject&&e.contextHash===hash&&e.sessionId===sessionId&&typeof e.mechanism==='string'&&e.mechanism.length>0&&e.revokedAt===null&&Number.isSafeInteger(e.verifiedAt)&&Number.isSafeInteger(e.expiresAt)&&e.verifiedAt<=now&&e.expiresAt>now&&now-e.verifiedAt<freshness;
}
/** No operational grant decision. Reasons are diagnostics; complete fixtures still cannot enable access. */
export function staffReadiness(db:D1Database,verifier:FactorVerifier|null=null,freshness:number|null=null){
 return async(context:AssuranceContext,sessionId:string)=>{
  const reasons:string[]=[];
  try{
   const c=validateContext(context),hash=await contextDigest(c),subject=await liveSubject(db,sessionId),now=Date.now();
   if(subject!==c.subject)return {allowed:false as const,reasons:['ASSURANCE_SUBJECT_MISMATCH']};
   if(!await matchingRequest(db,c))return {allowed:false as const,reasons:['ASSURANCE_REQUEST_INVALID']};
   const denied=await db.prepare("SELECT id FROM nexus_rbac_denies WHERE user_id=? AND project_id=? AND revoked_at IS NULL AND expires_at>? AND permission_id IN ('role.assign','*') AND (resource_id IS NULL OR resource_id=?)").bind(subject,c.project,now,c.requestId).first();if(denied)reasons.push('ASSURANCE_EXPLICIT_DENY');
   for(const kind of ['MFA','REAUTH'] as const){const e=verifier?await verifier.read(kind,hash,subject,sessionId):null;const bound=kind==='REAUTH'&&typeof freshness==='number'?Math.min(freshness,300_000):freshness;if(!validFactor(e,subject,hash,sessionId,now,bound))reasons.push('ASSURANCE_'+kind+'_UNVERIFIED');}
   for(const kind of ['AGREEMENT','KNOWLEDGE'] as const){
    // No guessed "latest" version: multiple applicable versions are ambiguous and deny.
    const docs=await db.prepare("SELECT id,version,content_hash FROM nexus_staff_documents WHERE project_id=? AND role_id=? AND kind=? AND status='PUBLISHED' AND effective_at<=?").bind(c.project,c.role,kind,now).all<{id:string;version:string;content_hash:string}>();
    if(docs.results.length!==1){reasons.push('ASSURANCE_'+kind+'_VERSION_UNRESOLVED');continue;}
    const doc=docs.results[0];
    if(kind==='AGREEMENT'){
     const acceptance=await db.prepare('SELECT id FROM nexus_staff_acceptances WHERE user_id=? AND document_id=? AND document_version=? AND content_hash=? AND context_hash=?').bind(subject,doc.id,doc.version,doc.content_hash,hash).first();if(!acceptance)reasons.push('ASSURANCE_AGREEMENT_MISSING');
    }else reasons.push('ASSURANCE_KNOWLEDGE_QUALIFICATION_POLICY_UNAVAILABLE');
   }
   reasons.push('ASSURANCE_APPROVER_AUTHORITY_UNAVAILABLE','ASSURANCE_INDEPENDENT_AUDIT_UNAVAILABLE','ASSURANCE_ACTIVATION_DISABLED');
   return {allowed:false as const,reasons};
  }catch{return {allowed:false as const,reasons:['ASSURANCE_DEPENDENCY_UNAVAILABLE']};}
 };
}
