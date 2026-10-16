import {env} from 'cloudflare:workers';
import {ApiError,apiError,jsonResponse,ownedSubmission,principal,requestId,requireCapability} from '../../../../../db/controlPlane';
/** Read-only durable receipt lookup. Absence never proves that an external effect did not occur. */
export async function GET(request:Request){const rid=requestId(request);try{
 const actor=await principal(request);requireCapability(actor,'submission:create');
 const q=new URL(request.url).searchParams;
 if([...q.keys()].some(k=>!['operation','resource','key','payloadHash'].includes(k))||['operation','resource','key','payloadHash'].some(k=>q.getAll(k).length!==1))throw new ApiError('INVALID_STATUS_QUERY','Exact operation identity is required');
 const op=q.get('operation')!,resource=q.get('resource')!,key=q.get('key')!,hash=q.get('payloadHash')!;
 if(!['create','init','complete','finalize','withdraw'].includes(op)||!/^[A-Za-z0-9._:-]{1,128}$/.test(resource)||!/^[A-Za-z0-9._:-]{8,128}$/.test(key)||!/^[a-f0-9]{64}$/.test(hash)||op==='create'&&resource!=='account')throw new ApiError('INVALID_STATUS_QUERY','Invalid operation identity');
 if(['finalize','withdraw','init'].includes(op))await ownedSubmission(resource,actor.id);
 if(op==='complete'){const upload=await env.DB.prepare('SELECT submission_id FROM artifact_uploads WHERE id=? AND owner_id=?').bind(resource,actor.id).first<{submission_id:string}>();if(!upload)throw new ApiError('UPLOAD_NOT_FOUND','Upload is unavailable',404);await ownedSubmission(upload.submission_id,actor.id);}
 const operation=op==='create'?'submission:create':op==='init'?`upload:create:${resource}`:op==='complete'?`upload:complete:${resource}`:`submission:${op}:${resource}`;
 const auth="EXISTS(SELECT 1 FROM users u JOIN launcher_sessions s ON s.user_id=u.id JOIN control_plane_roles r ON r.user_id=u.id WHERE u.id=? AND u.status='active' AND s.token_hash=? AND s.expires_at>? AND r.role='CREATOR')";
 const row=await env.DB.prepare('SELECT status,response_json,request_hash FROM control_plane_idempotency WHERE actor_id=? AND operation=? AND idem_key=? AND '+auth).bind(actor.id,operation,key,actor.id,actor.sessionHash,Date.now()).first<{status:number;response_json:string;request_hash:string|null}>();
 if(row){if(row.status!==(op==='create'||op==='init'?201:200))throw new ApiError('RECEIPT_UNVERIFIED','Receipt status is not a committed result',409);if(row.request_hash!==hash)throw new ApiError('IDEMPOTENCY_CONFLICT','Receipt is not bound to this payload',409);const value=JSON.parse(row.response_json) as Record<string,unknown>;
  if(op==='create')await ownedSubmission(String(value.submissionId),actor.id);
  const result:Record<string,unknown>={};for(const field of ['submissionId','projectId','revision','state','version','uploadId','partSize','expiresAt','artifactId','size','sha256','scanState'])if(Object.hasOwn(value,field))result[field]=value[field];
  return jsonResponse({state:'CONFIRMED',result,status:row.status},200,rid);
 }
 const current=await env.DB.prepare('SELECT 1 ok WHERE '+auth).bind(actor.id,actor.sessionHash,Date.now()).first();if(!current)throw new ApiError('AUTH_REQUIRED','Current issuer is unavailable',401);
 if(op==='init'){const intent=await env.DB.prepare('SELECT request_hash,issuer_session_hash,expires_at FROM creator_upload_initializations WHERE actor_id=? AND submission_id=? AND operation_key=?').bind(actor.id,resource,key).first<{request_hash:string;issuer_session_hash:string;expires_at:number}>();if(intent){if(intent.request_hash!==hash)throw new ApiError('IDEMPOTENCY_CONFLICT','Intent payload differs',409);if(intent.issuer_session_hash!==actor.sessionHash)throw new ApiError('FORBIDDEN','Original issuer is unavailable',403);if(intent.expires_at<=Date.now())throw new ApiError('OPERATION_EXPIRED','Operation context expired',410);}}
 return jsonResponse({state:'UNKNOWN'},200,rid);
}catch(e){return apiError(e,rid)}}
