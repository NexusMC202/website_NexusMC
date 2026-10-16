import {env} from 'cloudflare:workers';
import {applyPaymentEvent,PaymentError,validatePaymentEvent} from '../../../../db/storePayment';
export async function POST(request:Request){
 try{
  const config=env as unknown as {PAYMENT_WEBHOOK_SECRET?:string;PAYMENT_PROVIDER?:string};
  if(!config.PAYMENT_WEBHOOK_SECRET||!config.PAYMENT_PROVIDER)throw new PaymentError('WEBHOOK_NOT_CONFIGURED',503);
  if(!request.headers.get('content-type')?.startsWith('application/json'))throw new PaymentError('JSON_REQUIRED',415);
  const reader=request.body?.getReader();if(!reader)throw new PaymentError('INVALID_EVENT',422);
  let size=0;const chunks:Uint8Array[]=[];
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>32768){await reader.cancel();throw new PaymentError('BODY_TOO_LARGE',413);}chunks.push(value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
  const supplied=request.headers.get('x-nexus-signature')??'';
  if(!/^[a-fA-F0-9]{64}$/.test(supplied))throw new PaymentError('INVALID_SIGNATURE',401);
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(config.PAYMENT_WEBHOOK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const signature=Uint8Array.from(supplied.match(/../g)!,v=>parseInt(v,16));
  if(!await crypto.subtle.verify('HMAC',key,signature,bytes))throw new PaymentError('INVALID_SIGNATURE',401);
  let parsed:unknown;try{parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw new PaymentError('INVALID_EVENT',422);}
  const event=validatePaymentEvent(parsed),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  return Response.json(await applyPaymentEvent(event,config.PAYMENT_PROVIDER,hash),{headers:{'Cache-Control':'no-store'}});
 }catch(e){const error=e instanceof PaymentError?e:new PaymentError('PAYMENT_STORAGE_UNAVAILABLE',503);return Response.json({error:error.code},{status:error.status,headers:{'Cache-Control':'no-store'}});}
}
