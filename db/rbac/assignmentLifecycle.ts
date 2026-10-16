import { ROLE_RANK } from './evaluator';
import { isPermission } from './permissions';
export const STATES=['PENDING','ACTIVE','SUSPENDED','REVOKED','EXPIRED','REJECTED'] as const;
export type AssignmentState=typeof STATES[number];
export interface ExactScope {project:'NEXUS'|'Gearmorph';subject:string;resources:string[]}
const id=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
export function validateScope(value:unknown):ExactScope {
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('SCOPE_INVALID');
 const s=value as Record<string,unknown>;
 if(Object.keys(s).sort().join(',')!=='project,resources,subject'||typeof s.project!=='string'||!['NEXUS','Gearmorph'].includes(s.project)||!id(s.subject)||!Array.isArray(s.resources)||s.resources.length===0||s.resources.length>100||!s.resources.every(id)||new Set(s.resources).size!==s.resources.length)throw Error('SCOPE_INVALID');
 return {project:s.project as ExactScope['project'],subject:s.subject,resources:[...s.resources].sort()};
}
export function scopeContains(scope:ExactScope,project:string,subject:string,resource:string){
 const checked=validateScope(scope);return checked.project===project&&checked.subject===subject&&checked.resources.includes(resource);
}
/** Pure engineering state model; ACTIVE arrows describe future prerequisites,
 * not permission to execute them. Repository only supports passive requests.
 */
export function transitionAllowed(from:unknown,to:unknown):boolean {
 const transitions:Record<AssignmentState,AssignmentState[]>={PENDING:['ACTIVE','REJECTED','EXPIRED'],ACTIVE:['SUSPENDED','REVOKED','EXPIRED'],SUSPENDED:['ACTIVE','REVOKED','EXPIRED'],REVOKED:[],EXPIRED:[],REJECTED:[]};
 return typeof from==='string'&&Object.hasOwn(transitions,from)&&transitions[from as AssignmentState].includes(to as AssignmentState);
}
export function checkLifecycle(input:{actor:string;subject:string;role:unknown;permission:unknown;scope:unknown;now:number;expiresAt:number;sessionExpiresAt:number;active:boolean;explicitDeny:boolean}):{allowed:false;reason:string}{
 const deny=(reason:string)=>({allowed:false as const,reason});
 if(!id(input.actor)||!id(input.subject)||input.actor===input.subject)return deny('SUBJECT_INVALID');
 if(!isPermission(input.permission)||input.permission!=='role.assign')return deny('PERMISSION_INVALID');
 if(typeof input.role!=='string'||!Object.hasOwn(ROLE_RANK,input.role)||['Helper','Owner'].includes(input.role))return deny('ROLE_INVALID');
 let scope:ExactScope;try{scope=validateScope(input.scope);}catch{return deny('SCOPE_INVALID');}
 if(scope.subject!==input.subject)return deny('SUBJECT_SCOPE_MISMATCH');
 if(!input.active||!Number.isSafeInteger(input.now)||!Number.isSafeInteger(input.sessionExpiresAt)||input.sessionExpiresAt<=input.now)return deny('SESSION_INVALID');
 if(input.explicitDeny!==false)return deny('EXPLICIT_DENY');
 if(!Number.isSafeInteger(input.expiresAt)||input.expiresAt<=input.now)return deny('ASSIGNMENT_EXPIRED');
 return deny('VERIFIED_ASSURANCE_APPROVAL_AUDIT_UNAVAILABLE');
}
