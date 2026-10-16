import { env } from "cloudflare:workers";
import { apiError,expectedVersion,artifacts,creatorArtifactFence,ownedSubmission,ApiError,jsonResponse,limits,principal,requestId,requireCapability } from "../../../../../../../db/controlPlane";
export async function PUT(request:Request,{params}:{params:Promise<{uploadId:string,partNumber:string}>}){
 const rid=requestId(request);
 try{
  const actor=await principal(request);requireCapability(actor,"submission:create");const p=await params,part=Number(p.partNumber);
  if(!/^[1-9][0-9]*$/.test(p.partNumber)||!Number.isInteger(part)||part>10000)throw new ApiError("INVALID_PART","Part number is invalid");
  const row=await env.DB.prepare("SELECT * FROM artifact_uploads WHERE id=? AND owner_id=? AND state='UPLOADING' AND expires_at>?").bind(p.uploadId,actor.id,Date.now()).first<Record<string,unknown>>();
  if(!row)throw new ApiError("UPLOAD_NOT_FOUND","Upload is unavailable or expired",404);
  const submission=await ownedSubmission(String(row.submission_id),actor.id,true);
  const clientVersion=request.headers.get('x-expected-submission-version');expectedVersion(clientVersion && /^[1-9][0-9]*$/.test(clientVersion)?Number(clientVersion):null,submission.version);if(!['DRAFT','UPLOADING'].includes(String(submission.state)))throw new ApiError('REVISION_IMMUTABLE','Finalized revisions cannot accept artifacts',409);
  const data=await request.arrayBuffer();if(data.byteLength<1||data.byteLength>limits.partBytes)throw new ApiError("INVALID_PART","Part size is outside the configured limit");
  const expected=request.headers.get("x-part-sha256")??"",actual=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),x=>x.toString(16).padStart(2,"0")).join("");
  if(expected!==actual)throw new ApiError("PART_HASH_MISMATCH","Part checksum mismatch",422);
  const now=Date.now(),fence=creatorArtifactFence(actor,String(row.submission_id),Number(submission.version),now),execution=crypto.randomUUID();
  // Reserve before R2; a lost reply is UNKNOWN, never a reason to resend a part.
  await env.DB.prepare("INSERT INTO creator_part_effects(upload_id,part_number,sha256,size,state,execution_id,created_at) SELECT ?,?,?,?,'SENDING',?,? WHERE "+fence.sql+" AND NOT EXISTS(SELECT 1 FROM creator_complete_effects WHERE upload_id=?) AND EXISTS(SELECT 1 FROM artifact_uploads WHERE id=? AND owner_id=? AND state='UPLOADING' AND expires_at>?) ON CONFLICT(upload_id,part_number) DO NOTHING").bind(p.uploadId,part,actual,data.byteLength,execution,now,...fence.args,p.uploadId,p.uploadId,actor.id,now).run();
  const claim=await env.DB.prepare('SELECT * FROM creator_part_effects WHERE upload_id=? AND part_number=?').bind(p.uploadId,part).first<{execution_id:string;sha256:string;size:number;state:string}>();
  if(!claim)throw new ApiError('UPLOAD_WRITE_CONFLICT','Authorization or state changed',409);
  if(claim.sha256!==actual||claim.size!==data.byteLength)throw new ApiError('PART_REPLAY_CONFLICT','Part identity is already bound',409);
  if(claim.execution_id!==execution){
   if(claim.state!=='CONFIRMED')throw new ApiError('PART_RECONCILIATION_REQUIRED','Uncertain or in-flight part must not be repeated',409);
   const saved=await env.DB.prepare('SELECT part_number,etag,size FROM artifact_upload_parts WHERE upload_id=? AND part_number=? AND sha256=? AND '+fence.sql).bind(p.uploadId,part,actual,...fence.args).first();
   if(!saved)throw new ApiError('UPLOAD_WRITE_CONFLICT','Current authorization changed',409);
   return jsonResponse({partNumber:part,etag:saved.etag,size:saved.size},200,rid);
  }
  try{
   const result=await artifacts().resumeMultipartUpload(String(row.object_key),String(row.multipart_id)).uploadPart(part,data);
   const commit=creatorArtifactFence(actor,String(row.submission_id),Number(submission.version),Date.now());
   await env.DB.batch([
    env.DB.prepare("INSERT INTO artifact_upload_parts(upload_id,part_number,etag,size,sha256,created_at) SELECT ?,?,?,?,?,? WHERE "+commit.sql+" AND EXISTS(SELECT 1 FROM artifact_uploads WHERE id=? AND owner_id=? AND state='UPLOADING' AND expires_at>?) AND EXISTS(SELECT 1 FROM creator_part_effects WHERE upload_id=? AND part_number=? AND execution_id=? AND state='SENDING')").bind(p.uploadId,part,result.etag,data.byteLength,actual,Date.now(),...commit.args,p.uploadId,actor.id,Date.now(),p.uploadId,part,execution),
    env.DB.prepare("UPDATE creator_part_effects SET state='CONFIRMED' WHERE upload_id=? AND part_number=? AND execution_id=? AND changes()>0").bind(p.uploadId,part,execution),
    env.DB.prepare("INSERT INTO control_plane_audit(id,actor_id,action,target_type,target_id,request_id,detail_json,created_at) SELECT ?,?,'upload.part.confirmed','upload',?,?,?,? WHERE EXISTS(SELECT 1 FROM creator_part_effects WHERE upload_id=? AND part_number=? AND execution_id=? AND state='CONFIRMED')").bind(crypto.randomUUID(),actor.id,p.uploadId,rid,JSON.stringify({partNumber:part,sha256:actual,size:data.byteLength}),Date.now(),p.uploadId,part,execution),
   ]);
   const saved=await env.DB.prepare("SELECT 1 ok FROM creator_part_effects WHERE upload_id=? AND part_number=? AND execution_id=? AND state='CONFIRMED'").bind(p.uploadId,part,execution).first();
   if(!saved)throw new ApiError('UPLOAD_WRITE_CONFLICT','Authorization or state changed',409);
   return jsonResponse({partNumber:part,etag:result.etag,size:data.byteLength},200,rid);
  }catch(error){
   await env.DB.prepare("UPDATE creator_part_effects SET state='UNKNOWN' WHERE upload_id=? AND part_number=? AND execution_id=? AND state='SENDING'").bind(p.uploadId,part,execution).run();
   if(error instanceof ApiError)throw error;
   throw new ApiError('PART_RECONCILIATION_REQUIRED','Part transport outcome is unknown',409);
  }
 }catch(e){return apiError(e,rid);}
}
