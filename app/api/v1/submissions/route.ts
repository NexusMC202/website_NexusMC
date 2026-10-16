import { env } from "cloudflare:workers";
import { ApiError,apiError,idempotencyKey,jsonResponse,limits,principal,replay,requestHash,requestId,requireCapability } from "../../../../db/controlPlane";
export async function GET(request:Request){const id=requestId(request);try{const actor=await principal(request);requireCapability(actor,"submission:read");const rows=await env.DB.prepare("SELECT id,project_id,revision,state,version,metadata_json,validation_json,created_at,updated_at FROM world_submissions WHERE owner_id=? OR EXISTS(SELECT 1 FROM project_collaborators c WHERE c.project_id=world_submissions.project_id AND c.user_id=?) ORDER BY updated_at DESC LIMIT 100").bind(actor.id,actor.id).all();return jsonResponse({submissions:rows.results},200,id)}catch(e){return apiError(e,id)}}
export async function POST(request:Request){
 const rid=requestId(request);
 try{
  const actor=await principal(request);requireCapability(actor,"submission:create");
  const raw=await request.text();if(new TextEncoder().encode(raw).length>limits.metadataBytes)throw new ApiError("INVALID_METADATA","Metadata too large",413);
  const hash=await requestHash(raw),key=idempotencyKey(request),old=await replay(actor.id,"submission:create",key,hash);
  if(old)return jsonResponse(JSON.parse(old.response_json),old.status,rid);
  const body=JSON.parse(raw),projectId=String(body.projectId??crypto.randomUUID()),slug=String(body.slug??"").toLowerCase(),title=String(body.title??"").trim();
  if(!/^[A-Za-z0-9._:-]{1,128}$/.test(projectId)||!/^[a-z0-9][a-z0-9-]{2,63}$/.test(slug)||!title||title.length>120)throw new ApiError("INVALID_METADATA","Invalid metadata",422);
  if(typeof body.expectedRevision!=='number'||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0)throw new ApiError('EXPECTED_REVISION_REQUIRED','Nonnegative expectedRevision is required',428);
  const now=Date.now(),submissionId=crypto.randomUUID();
  const fence="EXISTS(SELECT 1 FROM users u JOIN launcher_sessions s ON s.user_id=u.id JOIN control_plane_roles r ON r.user_id=u.id WHERE u.id=? AND u.status='active' AND s.token_hash=? AND s.expires_at>? AND r.role='CREATOR') AND NOT EXISTS(SELECT 1 FROM control_plane_idempotency WHERE actor_id=? AND operation='submission:create' AND idem_key=?) AND COALESCE((SELECT MAX(revision) FROM world_submissions WHERE project_id=?),0)=?";
  const args=[actor.id,actor.sessionHash,now,actor.id,key,projectId,body.expectedRevision];
  await env.DB.batch([
   env.DB.prepare(`INSERT INTO world_projects(id,owner_id,slug,title,created_at,updated_at) SELECT ?,?,?,?,?,? WHERE ${fence} ON CONFLICT(id) DO UPDATE SET title=excluded.title,updated_at=excluded.updated_at WHERE world_projects.owner_id=excluded.owner_id`).bind(projectId,actor.id,slug,title,now,now,...args),
   env.DB.prepare(`INSERT INTO world_submissions(id,project_id,owner_id,revision,state,metadata_json,created_at,updated_at) SELECT ?,?,?,COALESCE((SELECT MAX(revision) FROM world_submissions WHERE project_id=?),0)+1,'DRAFT',?,?,? WHERE ${fence} AND EXISTS(SELECT 1 FROM world_projects WHERE id=? AND owner_id=?)`).bind(submissionId,projectId,actor.id,projectId,JSON.stringify(body),now,now,...args,projectId,actor.id),
   env.DB.prepare("INSERT INTO control_plane_audit(id,actor_id,action,target_type,target_id,request_id,detail_json,created_at) SELECT ?,?,'submission.created','submission',?,?,'{}',? WHERE EXISTS(SELECT 1 FROM world_submissions WHERE id=? AND owner_id=?)").bind(crypto.randomUUID(),actor.id,submissionId,rid,now,submissionId,actor.id),
   env.DB.prepare("INSERT INTO control_plane_idempotency(actor_id,operation,idem_key,status,response_json,created_at,request_hash) SELECT ?,'submission:create',?,201,json_object('submissionId',id,'projectId',project_id,'revision',revision,'state',state,'version',version),?,? FROM world_submissions WHERE id=? AND owner_id=?").bind(actor.id,key,now,hash,submissionId,actor.id),
  ]);
  const saved=await replay(actor.id,"submission:create",key,hash);
  if(!saved)throw new ApiError("PROJECT_WRITE_CONFLICT","Project ownership or current authorization changed",409);
  return jsonResponse(JSON.parse(saved.response_json),saved.status,rid);
 }catch(e){return apiError(e,rid)}
}
