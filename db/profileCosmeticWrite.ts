import { cosmeticReplay } from './cosmeticReplay';
import {env} from 'cloudflare:workers';
import {authenticatedUser,ensureAuthTables,readSessionId} from './auth';
/** Existing owner-only frame/background selection; no staff authority or new permission IDs. */
export async function selectProfileCosmetic(request:Request,kind:'frame'|'background'){
 const origin=request.headers.get('origin');
 if(origin&&origin!==new URL(request.url).origin)return Response.json({error:'INVALID_ORIGIN'},{status:403});
 if(!request.headers.get('content-type')?.startsWith('application/json'))return Response.json({error:'JSON_REQUIRED'},{status:415});
 await ensureAuthTables();const user=await authenticatedUser(request);
 if(!user)return Response.json({error:'AUTH_REQUIRED'},{status:401});
 const body=await request.json().catch(()=>null) as Record<string,unknown>|null;
 if(!body||Array.isArray(body)||Object.keys(body).some(k=>k!=='productId')||!Object.hasOwn(body,'productId')||!(body.productId===null||typeof body.productId==='string'&&/^[A-Za-z0-9._:-]{1,128}$/.test(body.productId)))return Response.json({error:'INVALID_COSMETIC'},{status:422});
 const column=kind==='frame'?'active_frame':'active_background',type=kind==='frame'?'PROFILE_FRAME':'PROFILE_BACKGROUND',now=Date.now(),product=body.productId as string|null;
 const fence={predicate:"status='active' AND EXISTS(SELECT 1 FROM sessions s WHERE s.user_id=users.id AND s.id=? AND s.expires_at>? AND s.remaining_entries>0) AND (? IS NULL OR EXISTS(SELECT 1 FROM entitlements e JOIN products p ON p.id=e.resource_id WHERE e.user_id=users.id AND e.resource_id=? AND p.type=? AND e.revoked_at IS NULL AND (e.expires_at IS NULL OR e.expires_at>?)))",bindings:[readSessionId(request)??'',now,product,product,type,now]};
 return cosmeticReplay(env.DB,request,user.id,readSessionId(request)??'',kind,{productId:product},{ok:true,[kind==='frame'?'activeFrame':'activeBackground']:product},fence,(predicate,event)=>[
 env.DB.prepare(`UPDATE users SET ${column}=? WHERE id=? AND ${predicate}`).bind(product,user.id,...fence.bindings),
 env.DB.prepare("INSERT INTO user_activity SELECT ?,?,?,?,'website',? WHERE changes()>0").bind(event,user.id,kind,product??'DEFAULT',now),
 env.DB.prepare("INSERT INTO store_audit_log SELECT ?,?,'COSMETIC_CHANGED',?,?,?,? WHERE changes()>0").bind(crypto.randomUUID(),user.id,kind,product??'DEFAULT','{}',now),
 ],body);
}
