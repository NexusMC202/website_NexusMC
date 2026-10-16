import {env} from 'cloudflare:workers';
import {authenticatedUser,readSessionId,ensureAuthTables,recordUserActivity} from '../../../../db/auth';
import {guardAuthRequest} from '../../../../db/authRateLimit';
import {accountFields} from '../../../../db/accountPolicy';
import {allowMinecraftNick,offlineMinecraftUuid} from '../../../../db/minecraftServer';
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(request:Request){
 const gate=await guardAuthRequest(request,'token');if(gate instanceof Response)return gate;
 await ensureAuthTables();const user=await authenticatedUser(request);if(!user)return reply({error:'Войдите в аккаунт.'},401);
 const nick=new URL(request.url).searchParams.get('nick');if(nick===null)return reply({email:user.email,minecraftNick:user.minecraft_nick,profileCompleted:Boolean(user.minecraft_nick)});
 let fields;try{fields=accountFields(user.email,nick,'validation-only-password')}catch(e){return reply({available:false,error:e instanceof Error?e.message:'Некорректный ник.'},400)}
 const found=await env.DB.prepare('SELECT id FROM users WHERE lower(minecraft_nick)=? OR lower(username)=? LIMIT 1').bind(fields.username,fields.username).first<{id:string}>();
 return reply({available:!found||found.id===user.id});
}
export async function POST(request:Request){
 const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return reply({error:'Недопустимый источник запроса.'},403);
 const gate=await guardAuthRequest(request,'verify');if(gate instanceof Response)return gate;request=gate;
 await ensureAuthTables();const user=await authenticatedUser(request);if(!user)return reply({error:'Войдите в аккаунт.'},401);
 if(user.minecraft_nick)return reply({error:'Игровой профиль уже настроен.'},409);
 const {minecraftNick}=await request.json() as {minecraftNick?:string};let fields;
 try{fields=accountFields(user.email,minecraftNick??'','validation-only-password')}catch(e){return reply({error:e instanceof Error?e.message:'Некорректный ник.'},400)}
 const nick=minecraftNick!.trim();
 try{
  const claimed=await env.DB.prepare("UPDATE users SET minecraft_nick=?,username=?,display_name=?,minecraft_uuid=?,updated_at=? WHERE id=? AND minecraft_nick='' AND status='active' AND EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=users.id AND expires_at>? AND remaining_entries>0) RETURNING id").bind(nick,fields.username,nick,offlineMinecraftUuid(nick),Date.now(),user.id,readSessionId(request),Date.now()).first();
  if(!claimed)return reply({error:'Профиль уже изменён. Обновите страницу.'},409);
 }catch(e){if(String(e).includes('UNIQUE constraint'))return reply({error:'Этот ник уже занят в NEXUS.'},409);return reply({error:'Не удалось сохранить ник. Попробуйте позже.'},503)}
 // Identity is committed; whitelist outage must not discard a verified account.
 try{await allowMinecraftNick(nick)}catch{console.error(JSON.stringify({event:'profile_setup_whitelist_sync_failed',userId:user.id}))}
 await recordUserActivity(user.id,'profile_setup','Игровой профиль настроен','website');
 return reply({ok:true,profileCompleted:true,minecraftNick:nick});
}
