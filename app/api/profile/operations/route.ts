import { env } from 'cloudflare:workers';
import { authenticatedUser, ensureAuthTables, readSessionId } from '../../../../db/auth';
import { canonical, digest } from '../../../../db/cosmeticReplay';
const operations=['tag','name-style','name-color','active-tag','frame','background'];
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
/** Cookie-derived identity context and read-only receipt lookup; no fallback writes or R2 access. */
export async function GET(request:Request){
 try{
 const url=new URL(request.url),origin=request.headers.get('origin');
 if(origin&&origin!==url.origin)return reply({error:'INVALID_ORIGIN'},403);
 await ensureAuthTables();const user=await authenticatedUser(request),session=readSessionId(request);
 if(!user||!session)return reply({error:'AUTH_REQUIRED'},401);
 const binding=await digest(session),context=user.id+':'+binding;
 // Recheck live identity at the read boundary; do not consume restoration entries.
 const alive=await env.DB.prepare("SELECT 1 ok FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.id=? AND users.id=? AND users.status='active' AND sessions.expires_at>? AND sessions.remaining_entries>0").bind(session,user.id,Date.now()).first();
 if(!alive)return reply({error:'AUTH_REQUIRED'},401);
 if(!url.search)return reply({accountId:user.id,sessionBinding:binding,resource:'main:user:'+user.id});
 const fields=['operation','resource','key','payloadHash'];
 if([...url.searchParams.keys()].some(k=>!fields.includes(k))||fields.some(k=>url.searchParams.getAll(k).length!==1))return reply({error:'INVALID_STATUS_QUERY'},400);
 const operation=url.searchParams.get('operation')!,resource=url.searchParams.get('resource')!,key=url.searchParams.get('key')!,hash=url.searchParams.get('payloadHash')!;
 if(!operations.includes(operation)||!/^[A-Za-z0-9._:-]{8,128}$/.test(key)||!/^[a-f0-9]{64}$/.test(hash))return reply({error:'INVALID_STATUS_QUERY'},400);
 if(resource!=='main:user:'+user.id||request.headers.get('x-cosmetic-context')!==context)return reply({error:'OPERATION_BINDING_CONFLICT'},403);
 const row=await env.DB.prepare('SELECT issuer_binding,payload_hash,resource,state,response_json FROM cosmetic_operation_receipts WHERE actor_id=? AND operation=? AND operation_key=?').bind(user.id,operation,key).first<{issuer_binding:string;payload_hash:string;resource:string;state:string;response_json:string}>();
 if(!row)return reply({state:'UNKNOWN'});
 if(row.issuer_binding!==binding||row.resource!==resource)return reply({error:'OPERATION_BINDING_CONFLICT'},403);
 if(row.payload_hash!==hash)return reply({error:'IDEMPOTENCY_CONFLICT'},409);
 if(row.state!=='COMMITTED')return reply({state:'UNKNOWN'});
 // Only current actor's durable response, no provider diagnostics or cached client success.
 const current=await env.DB.prepare("SELECT 1 ok FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.id=? AND users.id=? AND users.status='active' AND sessions.expires_at>? AND sessions.remaining_entries>0").bind(session,user.id,Date.now()).first();
 if(!current)return reply({error:'AUTH_REQUIRED'},401);
 try{
  const fields:Record<string,string[]>={tag:['ok','style','tag'],'name-style':['ok','activeNameColor','nameStyleMode','nameStyleSecondary','nameGlyph','gradient','rainbow'],'name-color':['ok','activeNameColor'],'active-tag':['ok','activeTag'],frame:['ok','activeFrame'],background:['ok','activeBackground']};
  if(row.response_json.length>8192)throw Error();
  const result=JSON.parse(row.response_json);
  if(!result||Array.isArray(result)||result.ok!==true||Object.keys(result).some(k=>!fields[operation].includes(k))||fields[operation].some(k=>!Object.hasOwn(result,k))||/"[^"\\]*?(token|secret|password|cookie|authorization|credential|private_key)[^"\\]*":/i.test(canonical(result)))throw Error();
  return reply({state:'CONFIRMED',operation,resource,key,payloadHash:hash,result});
 }catch{return reply({error:'RECEIPT_INVALID'},503);}
 }catch{return reply({error:'STATUS_UNAVAILABLE'},503);}
}
