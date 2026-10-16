import { cosmeticReplay } from '../../../../db/cosmeticReplay';
import { env } from "cloudflare:workers";
import { authenticatedUser,ensureAuthTables,readSessionId } from "../../../../db/auth";
import { capabilities,enforceFallback } from "../../../../db/cosmetics";
export async function GET(request:Request){await ensureAuthTables();const user=await authenticatedUser(request);if(!user)return Response.json({error:"AUTH_REQUIRED"},{status:401});const owned=await enforceFallback(user.id);const current=await env.DB.prepare("SELECT active_name_color,name_style_mode,name_gradient_json,name_rainbow_json,active_tag FROM users WHERE id=?").bind(user.id).first<Record<string,string>>();return Response.json({entitlements:owned,current:{mode:current?.name_style_mode??"NONE",color:current?.active_name_color??"#FFFFFF",gradient:JSON.parse(current?.name_gradient_json||"null"),rainbow:JSON.parse(current?.name_rainbow_json||"null"),activeTag:current?.active_tag??null}})}
export async function PATCH(request:Request){
 const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return Response.json({error:'INVALID_ORIGIN'},{status:403});
 if(!request.headers.get('content-type')?.startsWith('application/json'))return Response.json({error:'JSON_REQUIRED'},{status:415});
 await ensureAuthTables();const user=await authenticatedUser(request);if(!user)return Response.json({error:'AUTH_REQUIRED'},{status:401});
 const body=await request.json().catch(()=>null) as Record<string,unknown>|null;
 if(!body||Array.isArray(body)||Object.keys(body).some(k=>k!=='activeTag')||!Object.hasOwn(body,'activeTag')||!(body.activeTag===null||typeof body.activeTag==='string'&&/^[A-Za-z0-9._:-]{1,128}$/.test(body.activeTag)))return Response.json({error:'INVALID_COSMETIC'},{status:422});
 const tag=body.activeTag===null?null:String(body.activeTag).toLowerCase(),now=Date.now();
 const caps=await capabilities(user.id);if(tag&&!caps.tags.some(t=>t.id===tag))return Response.json({error:'COSMETIC_NOT_OWNED'},{status:403});
 const fence={predicate:"status='active' AND EXISTS(SELECT 1 FROM sessions s WHERE s.user_id=users.id AND s.id=? AND s.expires_at>? AND s.remaining_entries>0) AND (? IS NULL OR EXISTS(SELECT 1 FROM user_tags t JOIN cosmetic_tags c ON c.id=t.tag_id WHERE t.user_id=users.id AND t.tag_id=? AND c.available=1 AND (t.expires_at IS NULL OR t.expires_at>?)) OR (?='custom:'||users.id AND EXISTS(SELECT 1 FROM personal_tags WHERE user_id=users.id) AND EXISTS(SELECT 1 FROM user_entitlements e WHERE e.user_id=users.id AND e.entitlement_key='TAG_CUSTOM' AND (e.expires_at IS NULL OR e.expires_at>?))))",bindings:[readSessionId(request)??'',now,tag,tag,now,tag,now]};
 return cosmeticReplay(env.DB,request,user.id,readSessionId(request)??'','active-tag',{activeTag:tag},{ok:true,activeTag:tag},fence,(predicate,event)=>[
 env.DB.prepare(`UPDATE users SET active_tag=? WHERE id=? AND ${predicate}`).bind(tag,user.id,...fence.bindings),
 env.DB.prepare("INSERT INTO user_activity SELECT ?,?,'active_tag',?,'website',? WHERE changes()>0").bind(event,user.id,tag??'DEFAULT',now),
 ],body);
}
