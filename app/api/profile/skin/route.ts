import {beginEffect,uploadedEffect,bindEffect,orphanEffect,effectFence,retireUnreferenced,type UploadEffect} from '../../../../db/uploadEffects';
import {boundedBody,uploadLimit,UploadError,singleMultipartPart} from '../../../../db/uploadSecurity';
import {validSkinPng} from '../../../../db/skinPng';
import { env } from "cloudflare:workers";
import { authenticatedUser, ensureAuthTables, readSessionId, validateMinecraftSkin } from "../../../../db/auth";

export async function GET(request: Request) {
  await ensureAuthTables();
  const user = await authenticatedUser(request);
  if (!user?.skin_key) return new Response(null, { status: 404 });
  const object = await env.SKINS.get(user.skin_key);
  if (!object) return new Response(null, { status: 404 });
  return new Response(object.body, { headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=300" } });
}

export async function PUT(request: Request) {
  const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return Response.json({error:'INVALID_ORIGIN'},{status:403});
  await ensureAuthTables();
  const user = await authenticatedUser(request);
  if (!user) return Response.json({ error: "Сначала войдите в аккаунт." }, { status: 401 });
  let data:FormData;
  try{await uploadLimit(env.DB,user.id,'skin',10);}catch(e){const error=e instanceof UploadError?e:new UploadError('UPLOAD_UNAVAILABLE',503);return Response.json({error:error.code},{status:error.status});}
  try{const body=await boundedBody(request,2*1024*1024+8192);singleMultipartPart(request,body);data=await new Request(request.url,{method:'PUT',headers:request.headers,body:body.slice().buffer}).formData();}
  catch(e){const error=e instanceof UploadError?e:new UploadError('INVALID_UPLOAD',400);return Response.json({error:error.code},{status:error.status});}
  if([...data].length!==1||!data.has('skin'))return Response.json({error:'ONE_SKIN_REQUIRED'},{status:400});
  const skin = data.get("skin");
  if (!(skin instanceof File) || !validateMinecraftSkin(skin)) {
    return Response.json({ error: "Выберите PNG-скин размером до 2 МБ." }, { status: 400 });
  }
  const bytes = new Uint8Array(await skin.arrayBuffer());
  if(!validSkinPng(bytes))return Response.json({error:'INVALID_SKIN_PNG'},{status:400});
  let effect:UploadEffect|undefined;
  try{
   effect=await beginEffect(env.DB,user.id,'skin',user.id);
   await env.SKINS.put(effect.key,bytes,{httpMetadata:{contentType:'image/png'}});
   await uploadedEffect(env.DB,effect);
   if(!await saveSelection(request,user.id,'skin_key',effect.key,user.skin_key??null,'skin','Загружен новый PNG-скин',effect)){
    await orphanEffect(env.DB,effect);return Response.json({error:'SKIN_WRITE_CONFLICT'},{status:409});
   }
   await retireUnreferenced(env.DB,user.id,'skin',user.id);
  }catch{if(effect)try{await orphanEffect(env.DB,effect);}catch{/* Durable state remains for inspection. */}return Response.json({error:'UPLOAD_RECONCILIATION_REQUIRED'},{status:503});}
  return Response.json({ ok: true, skinUrl: `/api/profile/skin?v=${Date.now()}` });
}

export async function PATCH(request: Request) {
  const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return Response.json({error:'INVALID_ORIGIN'},{status:403});
  if(!request.headers.get('content-type')?.startsWith('application/json'))return Response.json({error:'JSON_REQUIRED'},{status:415});
  await ensureAuthTables();
  const user = await authenticatedUser(request);
  if (!user) return Response.json({ error: "Сначала войдите в аккаунт." }, { status: 401 });
  const { model } = await request.json() as { model?: string };
  if (model !== "default" && model !== "slim") {
    return Response.json({ error: "Неизвестный тип рук." }, { status: 400 });
  }
  if(!await saveSelection(request,user.id,'skin_model',model,user.skin_model??null,'skin_model',model==='slim'?'Выбраны тонкие руки':'Выбраны обычные руки'))return Response.json({error:'SKIN_WRITE_CONFLICT'},{status:409});
  return Response.json({ ok: true, model });
}

async function saveSelection(request:Request,userId:string,column:'skin_key'|'skin_model',value:string,previous:string|null,kind:string,detail:string,effect?:UploadEffect){
 const now=Date.now();const result=await env.DB.batch([
  env.DB.prepare(`UPDATE users SET ${column}=? WHERE id=? AND ${column} IS ? AND status='active' AND EXISTS(SELECT 1 FROM sessions s WHERE s.user_id=users.id AND s.id=? AND s.expires_at>? AND s.remaining_entries>0) ${effect?' AND '+effectFence():''}`).bind(value,userId,previous,readSessionId(request)??'',now,...(effect?[effect.id,effect.key]:[])),
  env.DB.prepare("INSERT INTO user_activity SELECT ?,?,?,?,'website',? WHERE changes()>0").bind(crypto.randomUUID(),userId,kind,detail,now),
 ...(effect?[bindEffect(env.DB,effect)]:[]),
 ]);return Boolean(result[0].meta.changes);
}
