import { cosmeticReplay } from '../../../../db/cosmeticReplay';
import { env } from 'cloudflare:workers';
import { authenticatedUser, ensureAuthTables, readSessionId } from '../../../../db/auth';
import { hasNameEntitlement } from '../../../../db/nameStyles';
import { cosmeticWriteFence } from '../../../../db/cosmeticWrite';
import { personalTag, validateTagStyle } from '../../../../db/tagStyle';

export async function GET(request:Request) {
  await ensureAuthTables();
  const user=await authenticatedUser(request);
  if(!user)return Response.json({error:'AUTH_REQUIRED'},{status:401});
  const legacyAllowed=await hasNameEntitlement(user.id,'TAG_CUSTOM');
  const credit=await env.DB.prepare("SELECT balance FROM server_design_credits WHERE user_id=? AND server_id='main' AND kind='CUSTOM_TAG'").bind(user.id).first<{balance:number}>();
  const allowed=legacyAllowed||Number(credit?.balance||0)>0;
  const row=await env.DB.prepare('SELECT style_json FROM personal_tags WHERE user_id=?').bind(user.id).first<{style_json:string}>();
  return Response.json({allowed,style:row?JSON.parse(row.style_json):null},{headers:{'Cache-Control':'no-store'}});
}
export async function PATCH(request:Request) {
  const origin=request.headers.get('origin');
  if(origin && origin!==new URL(request.url).origin)return Response.json({error:'INVALID_ORIGIN'},{status:403});
  if(!request.headers.get('content-type')?.startsWith('application/json'))return Response.json({error:'JSON_REQUIRED'},{status:415});
  await ensureAuthTables();
  const user=await authenticatedUser(request);
  if(!user)return Response.json({error:'AUTH_REQUIRED'},{status:401});
  const reader=request.body?.getReader();
  if(!reader)return Response.json({error:'INVALID_JSON'},{status:400});
  let size=0,raw='';const decoder=new TextDecoder();
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
    if(size>4096){await reader.cancel();return Response.json({error:'BODY_TOO_LARGE'},{status:413})}
    raw+=decoder.decode(value,{stream:true});
  }
  raw+=decoder.decode();
  let body:unknown;try{body=JSON.parse(raw)}catch{return Response.json({error:'INVALID_JSON'},{status:400})}
  const style=validateTagStyle(body);
  if(!style)return Response.json({error:'Используйте 1–24 символа без скобок и кодов форматирования, цвета HEX и 2–5 цветов градиента.'},{status:400});
  const tag=personalTag(user.id,style), now=Date.now();
  const fence=cosmeticWriteFence(user.id,readSessionId(request) ?? '',now,'TAG_CUSTOM','CUSTOM_TAG');
  return cosmeticReplay(env.DB,request,user.id,readSessionId(request)??'', 'tag',style,{ok:true,style,tag},fence,(predicate,event)=>[
    env.DB.prepare(`UPDATE users SET active_tag=? WHERE id=? AND ${predicate}`).bind(tag.id,user.id,...fence.bindings),
    env.DB.prepare('INSERT INTO personal_tags(user_id,style_json,updated_at) SELECT ?,?,? WHERE changes()>0 ON CONFLICT(user_id) DO UPDATE SET style_json=excluded.style_json,updated_at=excluded.updated_at').bind(user.id,JSON.stringify(style),now),
    env.DB.prepare("INSERT INTO user_activity(id,user_id,kind,detail,source,created_at) SELECT ?,?,'custom_tag','Изменён личный тег','website',? WHERE changes()>0").bind(event,user.id,now),
    env.DB.prepare(fence.debitSql).bind(...fence.debitBindings),
  ],body);
}
