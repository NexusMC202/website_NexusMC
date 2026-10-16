import { env } from "cloudflare:workers";
import { authenticatedLauncherUser } from "./auth";

export type Capability = "submission:create"|"submission:read"|"submission:withdraw"|"review:read"|"review:decide"|"staging:publish";
const ROLE_CAPS: Record<string, Capability[]> = {
  PLAYER: [], CREATOR: ["submission:create","submission:read","submission:withdraw"],
  REVIEWER: ["review:read","review:decide"], ADMIN: ["submission:create","submission:read","submission:withdraw","review:read","review:decide","staging:publish"],
  PUBLISHER: ["staging:publish"],
};
export const limits = { metadataBytes: 128*1024, partBytes: 16*1024*1024, artifactBytes: 8*1024*1024*1024, sessionSeconds: 24*60*60 };

export class ApiError extends Error { constructor(public code:string, message:string, public status=400, public details?:unknown){super(message)} }
export function apiError(error: unknown, requestId=crypto.randomUUID()) {
  const item = error instanceof ApiError ? error : new ApiError("INTERNAL_ERROR", "Internal control-plane error", 500);
  return Response.json({code:item.code,message:item.message,requestId,...(item.details === undefined ? {} : {details:item.details})},{status:item.status,headers:{"cache-control":"no-store","x-request-id":requestId}});
}
export async function principal(request: Request) {
  const user = await authenticatedLauncherUser(request);
  if (!user) throw new ApiError("AUTH_REQUIRED","Launcher session is missing, expired, or revoked",401);
  const rows = await env.DB.prepare("SELECT role FROM control_plane_roles WHERE user_id=?").bind(user.id).all<{role:string}>();
  const roles = new Set(rows.results.map(x=>x.role));
  // Legacy account flags never become control-plane roles.
  const capabilities = new Set<Capability>(); roles.forEach(role=>(role==="CREATOR"?ROLE_CAPS.CREATOR:[]).forEach(x=>capabilities.add(x)));
  return {id:String(user.id),sessionHash:String(user.token_hash),roles:[...roles],capabilities:[...capabilities]};
}
export function requireCapability(actor: Awaited<ReturnType<typeof principal>>, capability: Capability) {
  if (["review:read","review:decide","staging:publish"].includes(capability)) throw new ApiError("RBAC_STAFF_DISABLED","Staff lifecycle and mandatory audit are not enabled",403);
  if (!actor.capabilities.includes(capability)) throw new ApiError("FORBIDDEN","Required capability is not granted by the server",403,{capability});
}
export function requestId(request:Request){return request.headers.get("x-request-id")?.slice(0,80)||crypto.randomUUID()}
export function idempotencyKey(request:Request){const key=request.headers.get("idempotency-key");if(!key||!/^[A-Za-z0-9._:-]{8,128}$/.test(key))throw new ApiError("IDEMPOTENCY_KEY_REQUIRED","A valid Idempotency-Key is required",400);return key}
export async function requestHash(raw:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),x=>x.toString(16).padStart(2,'0')).join('');}
export function expectedVersion(value:unknown,current?:unknown){if(typeof value!=='number'||!Number.isSafeInteger(value)||value<1)throw new ApiError('EXPECTED_VERSION_REQUIRED','A positive integer expectedVersion is required',428);if(current!==undefined&&value!==Number(current))throw new ApiError('VERSION_CONFLICT','Client version is stale',409);return value;}
export function versionBody(raw:string){let body;try{body=JSON.parse(raw);}catch{throw new ApiError('INVALID_JSON','Valid JSON is required',400);}if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>k!=='expectedVersion'))throw new ApiError('INVALID_VERSION_REQUEST','Only expectedVersion is accepted',400);expectedVersion(body.expectedVersion);return body as {expectedVersion:number};}
export async function replay(actor:string,operation:string,key:string,hash?:string){const row=await env.DB.prepare("SELECT status,response_json,request_hash FROM control_plane_idempotency WHERE actor_id=? AND operation=? AND idem_key=?").bind(actor,operation,key).first<{status:number,response_json:string,request_hash:string|null}>();if(row && hash!==undefined && row.request_hash!==hash)throw new ApiError('IDEMPOTENCY_CONFLICT','Receipt payload differs or is not bound',409);return row;}
export async function remember(actor:string,operation:string,key:string,status:number,value:unknown){await env.DB.prepare("INSERT INTO control_plane_idempotency(actor_id,operation,idem_key,status,response_json,created_at) VALUES(?,?,?,?,?,?)").bind(actor,operation,key,status,JSON.stringify(value),Date.now()).run()}
export function jsonResponse(value:unknown,status=200,id=crypto.randomUUID()){return Response.json(value,{status,headers:{"cache-control":"no-store","x-request-id":id}})}
export async function ownedSubmission(id:string,actorId:string,write=false){const row=await env.DB.prepare("SELECT * FROM world_submissions WHERE id=? AND (owner_id=? OR EXISTS(SELECT 1 FROM project_collaborators c WHERE c.project_id=world_submissions.project_id AND c.user_id=? AND (?=0 OR c.permission IN ('EDIT','MANAGE'))))").bind(id,actorId,actorId,write?1:0).first<Record<string,unknown>>();if(!row)throw new ApiError("SUBMISSION_NOT_FOUND","Submission does not exist or is not accessible",404);return row}
export function artifacts():R2Bucket {const bucket=(env as unknown as {ARTIFACTS?:R2Bucket}).ARTIFACTS;if(!bucket)throw new ApiError("STORAGE_UNAVAILABLE","Staging artifact storage is not configured",503);return bucket}
export async function audit(actorId:string,action:string,targetType:string,targetId:string,reqId:string,detail:unknown={}){await env.DB.prepare("INSERT INTO control_plane_audit(id,actor_id,action,target_type,target_id,request_id,detail_json,created_at) VALUES(?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),actorId,action,targetType,targetId,reqId,JSON.stringify(detail),Date.now()).run()}

/** Atomically commit an existing creator transition, its ordinary audit and replay receipt. */
export async function transitionSubmission(actor:Awaited<ReturnType<typeof principal>>,row:Record<string,unknown>,key:string,rid:string,state:'SUBMITTED'|'WITHDRAWN',validation:unknown={},hash?:string){
 hash??=await requestHash(JSON.stringify({id:row.id,version:row.version,state,validation}));
 const now=Date.now(),eventId=crypto.randomUUID(),operation=state==='SUBMITTED'?'submission:finalize:':'submission:withdraw:',op=operation+String(row.id),action=state==='SUBMITTED'?'SUBMIT':'WITHDRAW';
 const allowed=state==='SUBMITTED'?"state IN ('DRAFT','UPLOADING','READY')":"state NOT IN ('PUBLISHED','SUSPENDED','ARCHIVED','WITHDRAWN')";
 const artifact=state==='SUBMITTED'?"AND EXISTS(SELECT 1 FROM submission_artifacts a WHERE a.submission_id=world_submissions.id AND a.kind='CLIENT')":'';
 const result={submissionId:row.id,state,...(state==='SUBMITTED'?{validation}:{})};
 await env.DB.batch([
  env.DB.prepare(`UPDATE world_submissions SET state=?,validation_json=CASE WHEN ?='SUBMITTED' THEN ? ELSE validation_json END,finalized_at=CASE WHEN ?='SUBMITTED' THEN ? ELSE finalized_at END,updated_at=?,version=version+1 WHERE id=? AND version=? AND ${allowed} ${artifact} AND (owner_id=? OR EXISTS(SELECT 1 FROM project_collaborators c WHERE c.project_id=world_submissions.project_id AND c.user_id=? AND c.permission IN ('EDIT','MANAGE'))) AND EXISTS(SELECT 1 FROM users u JOIN launcher_sessions s ON s.user_id=u.id JOIN control_plane_roles r ON r.user_id=u.id WHERE u.id=? AND u.status='active' AND s.token_hash=? AND s.expires_at>? AND r.role='CREATOR') AND NOT EXISTS(SELECT 1 FROM control_plane_idempotency WHERE actor_id=? AND operation=? AND idem_key=?)`).bind(state,state,JSON.stringify(validation),state,now,now,row.id,row.version,actor.id,actor.id,actor.id,actor.sessionHash,now,actor.id,op,key),
  env.DB.prepare("INSERT INTO review_events(id,submission_id,actor_id,action,from_state,to_state,created_at) SELECT ?,?,?,?,?,?,? WHERE changes()>0").bind(eventId,row.id,actor.id,action,row.state,state,now),
  env.DB.prepare("INSERT INTO control_plane_audit(id,actor_id,action,target_type,target_id,request_id,detail_json,created_at) SELECT ?,?,?,'submission',?,?,?,? WHERE EXISTS(SELECT 1 FROM review_events WHERE id=?)").bind(crypto.randomUUID(),actor.id,state==='SUBMITTED'?'submission.finalized':'submission.withdrawn',row.id,rid,JSON.stringify(validation),now,eventId),
  env.DB.prepare("INSERT INTO control_plane_idempotency(actor_id,operation,idem_key,status,response_json,created_at,request_hash) SELECT ?,?,?,200,?,?,? WHERE EXISTS(SELECT 1 FROM review_events WHERE id=?)").bind(actor.id,op,key,JSON.stringify(result),now,hash,eventId),
 ]);
 const saved=await replay(actor.id,op,key,hash);if(!saved)throw new ApiError('SUBMISSION_WRITE_CONFLICT','Version or current authorization changed',409);
 return {value:JSON.parse(saved.response_json),status:saved.status};
}

export function creatorArtifactFence(actor:Awaited<ReturnType<typeof principal>>,submissionId:string,version:number,now:number){
 if(!Number.isSafeInteger(version)||version<1)throw new ApiError('VERSION_CONFLICT','Invalid submission version',409);
 return {sql:"EXISTS(SELECT 1 FROM world_submissions s WHERE s.id=? AND s.version=? AND s.state IN ('DRAFT','UPLOADING') AND (s.owner_id=? OR EXISTS(SELECT 1 FROM project_collaborators c WHERE c.project_id=s.project_id AND c.user_id=? AND c.permission IN ('EDIT','MANAGE')))) AND EXISTS(SELECT 1 FROM users u JOIN launcher_sessions l ON l.user_id=u.id JOIN control_plane_roles r ON r.user_id=u.id WHERE u.id=? AND u.status='active' AND l.token_hash=? AND l.expires_at>? AND r.role='CREATOR')",args:[submissionId,version,actor.id,actor.id,actor.id,actor.sessionHash,now]};
}
