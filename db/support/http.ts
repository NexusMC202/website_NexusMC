import {requireOwnTicketRead,requireOwnTicketPermission} from '../rbac/ticketRead';
import {env} from 'cloudflare:workers';
import {authenticatedLauncherUser,authenticatedUser,readSessionId} from '../auth';
import {support,SupportError,digest,key,type Destination,type Actor} from './service';

type Config={NEXUS_SUPPORT_ENABLED?:string;SUPPORT_BRIDGE_KEY?:string;SUPPORT_BRIDGE_PREVIOUS_KEY?:string;SUPPORT_BOT_ID?:string;SUPPORT_CHAT_ID?:string;SUPPORT_TOPIC_ID?:string};
async function body(request:Request):Promise<Record<string,unknown>> {
  if(!request.headers.get('content-type')?.startsWith('application/json'))throw new SupportError('JSON_REQUIRED',415);
  const reader=request.body?.getReader();if(!reader)throw new SupportError('BODY_REQUIRED',400);
  const chunks:Uint8Array[]=[];let length=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>32768){await reader.cancel();throw new SupportError('BODY_TOO_LARGE',413);}chunks.push(value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  let data;try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw new SupportError('INVALID_JSON',400);}
  if(!data||Array.isArray(data)||typeof data!=='object')throw new SupportError('INVALID_BODY',422);return data;
}
function fields(value:Record<string,unknown>,allowed:string[]){if(Object.keys(value).some(x=>!allowed.includes(x)))throw new SupportError('UNKNOWN_FIELD',422);}
function cursor(value:string|null){if(value===null)return undefined;if(!/^\d{1,16}$/.test(value)||!Number.isSafeInteger(Number(value)))throw new SupportError('INVALID_CURSOR',422);return Number(value);}
async function equal(a:string,b:string){const x=await digest(a),y=await digest(b);let n=0;for(let i=0;i<x.length;i++)n|=x.charCodeAt(i)^y.charCodeAt(i);return n===0;}
export async function supportHTTP(request:Request):Promise<Response> {
  const requestId=crypto.randomUUID(),headers={'Cache-Control':'no-store','X-Request-ID':requestId,'X-Content-Type-Options':'nosniff'};
  try{
    const config=env as unknown as Config;if(config.NEXUS_SUPPORT_ENABLED!=='true')throw new SupportError('SUPPORT_UNAVAILABLE',503);
    let api=support(env.DB);const url=new URL(request.url),path=url.pathname.replace(/\/$/,'');let value:unknown;let status=200;
    if(path.startsWith('/api/v1/support/bridge/')){
      if(request.method!=='POST')throw new SupportError('METHOD_NOT_ALLOWED',405);
      const token=request.headers.get('authorization')?.replace(/^Bearer /,'')??'';
      const keys=[config.SUPPORT_BRIDGE_KEY,config.SUPPORT_BRIDGE_PREVIOUS_KEY].filter((x):x is string=>typeof x==='string'&&x.length>=32);
      let authorized=false;for(const candidate of keys)authorized=(await equal(token,candidate))||authorized;
      if(!authorized)throw new SupportError('BRIDGE_UNAUTHORIZED',401);
      if(!/^\d+$/.test(config.SUPPORT_BOT_ID??'')||!/^-[0-9]+$/.test(config.SUPPORT_CHAT_ID??'')||!/^\d+$/.test(config.SUPPORT_TOPIC_ID??''))throw new SupportError('BRIDGE_UNCONFIGURED',503);
      const destination:Destination={botId:config.SUPPORT_BOT_ID!,chatId:config.SUPPORT_CHAT_ID!,topicId:config.SUPPORT_TOPIC_ID!};
      await api.limit('bridge','request',180);const input=await body(request);
      if(path.endsWith('/tasks/claim')){fields(input,['requestId']);value=await api.claim(destination,key(input.requestId));}
      else if(path.endsWith('/events')){
        fields(input,['eventId','actorId','chatId','topicId','replyToMessageId','text','action']);
        // Legacy Telegram bindings do not establish normative staff authority.
        await api.audit('bridge','rbac_staff_denied',null,{operation:'events',reason:'STAFF_PREREQUISITES_UNIMPLEMENTED',project:'NEXUS',requestId});
        throw new SupportError('RBAC_STAFF_NOT_ENABLED',403);
      }
      else {const match=path.match(/\/tasks\/([a-f0-9]{64})\/(begin|result|reconcile)$/);if(!match)throw new SupportError('NOT_FOUND',404);
        if(match[2]==='begin'){fields(input,['leaseToken']);value=await api.begin(match[1],key(input.leaseToken));}
        else if(match[2]==='result'){fields(input,['leaseToken','outcome','messageId','errorCode','retryAfterMs']);value=await api.result(match[1],input,destination);}
        else{fields(input,['actorId','outcome','messageId','eventId']);key(input.eventId);
          await api.audit('bridge','rbac_staff_denied',null,{operation:'reconcile',reason:'POLICY_MAPPING_UNAPPROVED',project:'NEXUS',requestId});
          throw new SupportError('RBAC_STAFF_NOT_ENABLED',403);}}
    } else {
      const bearer=request.headers.get('authorization'),cookie=request.headers.get('cookie');
      if(bearer&&cookie?.includes('nexus_session='))throw new SupportError('AMBIGUOUS_SESSION',400);
      const user=bearer?await authenticatedLauncherUser(request):await authenticatedUser(request);
      if(!user)throw new SupportError('AUTH_REQUIRED',401);
      const actor:Actor={id:String(user.id),source:bearer?'launcher':'website'};
      api=support(env.DB,{userId:actor.id,sessionKind:actor.source,sessionKey:bearer?String(user.token_hash??''):readSessionId(request)??''});
      const permit=async(permission:'ticket.read.own'|'ticket.reply'|'ticket.close'|'ticket.reopen'|'ticket.version.check',id?:string)=>{
        try{if(permission==='ticket.read.own')await requireOwnTicketRead(env.DB,{id:actor.id,session_expires_at:user.session_expires_at},id);else await requireOwnTicketPermission(env.DB,{id:actor.id,session_expires_at:user.session_expires_at},permission,id);}
        catch(error){await api.audit(actor.id,'rbac_permission_denied',null,{permission,reason:'AUTHORIZATION_REJECTED',project:'NEXUS',requestId});throw error;}
      };
      await api.limit(actor.id,'request',120);
      if(request.method!=='GET'&&!bearer&&(request.headers.get('origin')!==url.origin||request.headers.get('x-nexus-csrf')!=='1'))throw new SupportError('CSRF_REJECTED',403);
      if(path==='/api/v1/support/staff'){
        await api.audit(actor.id,'rbac_staff_denied',null,{operation:'staff_binding',reason:'POLICY_MAPPING_UNAPPROVED',project:'NEXUS',requestId});
        throw new SupportError('RBAC_STAFF_NOT_ENABLED',403);
      } else if(path==='/api/v1/support/tickets'){
        if(request.method==='GET'){await permit('ticket.read.own');value=await api.list(actor,url.searchParams.get('cursor')??undefined);}
        else if(request.method==='POST'){const input=await body(request);fields(input,['subject','category','text']);value=await api.create(actor,input,key(request.headers.get('idempotency-key')));status=201;}
        else throw new SupportError('METHOD_NOT_ALLOWED',405);
      } else {
        const match=path.match(/^\/api\/v1\/support\/tickets\/([a-f0-9]{64})\/(messages|close|reopen)$/);if(!match)throw new SupportError('NOT_FOUND',404);
        if(match[2]==='messages'){
          if(request.method==='GET'){await permit('ticket.read.own',match[1]);value=await api.history(actor,match[1],cursor(url.searchParams.get('after')));}
          else if(request.method==='POST'){await permit('ticket.reply',match[1]);await permit('ticket.version.check',match[1]);const input=await body(request);fields(input,['text','version']);value=await api.message(actor,match[1],input,key(request.headers.get('idempotency-key')));status=201;}
          else throw new SupportError('METHOD_NOT_ALLOWED',405);
        } else {if(request.method!=='POST')throw new SupportError('METHOD_NOT_ALLOWED',405);await permit(match[2]==='close'?'ticket.close':'ticket.reopen',match[1]);await permit('ticket.version.check',match[1]);const input=await body(request);fields(input,['version']);value=await api.status(actor,match[1],match[2]==='close',input.version as number);}
      }
    }
    return Response.json(value,{status,headers});
  }catch(error){const item=error instanceof SupportError?error:new SupportError('SUPPORT_STORAGE_UNAVAILABLE',503);return Response.json({code:item.code,error:item.code,requestId},{status:item.status,headers:{...headers,...(item.status===429?{'Retry-After':'60'}:{})}});}
}
