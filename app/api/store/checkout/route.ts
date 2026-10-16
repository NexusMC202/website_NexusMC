import {env} from 'cloudflare:workers';
import {authenticatedUser,ensureAuthTables,readSessionId} from '../../../../db/auth';
import {rateLimit} from '../../../../db/store';
import {PaymentError,validateSnapshot,type ProductSnapshot,type PurchaseSnapshot} from '../../../../db/storePayment';
const response=(v:unknown,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
type Receipt={payload_hash:string;order_id:string;state:string;response_json:string};
const intentHash=async(b:Record<string,unknown>)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([b.productId??null,b.planId??null,b.billingPeriod??(b.planId?'MONTHLY':null),b.serverId??'main'])))),v=>v.toString(16).padStart(2,'0')).join('');
const receiptReply=(r:Receipt)=>r.state==='DONE'?response(JSON.parse(r.response_json),201):response({error:'PAYMENT_PENDING_OR_UNCERTAIN',orderId:r.order_id,state:r.state},202);
export async function GET(request:Request){
 try{await ensureAuthTables();const user=await authenticatedUser(request);if(!user)return response({error:'AUTH_REQUIRED'},401);
  const frozenActor=request.headers.get('x-nexus-account-id');if(frozenActor&&frozenActor!==user.id)return response({error:'ACCOUNT_CHANGED'},409);
 const key=new URL(request.url).searchParams.get('key');if(key===null)return response({accountId:user.id});
 if(!/^[A-Za-z0-9_-]{16,128}$/.test(key))return response({error:'INVALID_OPERATION_KEY'},422);
 const row=await env.DB.prepare('SELECT payload_hash,order_id,state,response_json FROM checkout_operation_receipts WHERE actor_id=? AND operation_key=?').bind(user.id,key).first<Receipt>();
 return row?receiptReply(row):response({error:'OPERATION_NOT_FOUND'},404);
 }catch{return response({error:'CHECKOUT_UNAVAILABLE'},503);}
}
export async function POST(request:Request){
 try{
  const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)throw new PaymentError('INVALID_ORIGIN',403);
  if(!request.headers.get('content-type')?.startsWith('application/json'))throw new PaymentError('JSON_REQUIRED',415);
  await ensureAuthTables();const user=await authenticatedUser(request);if(!user)throw new PaymentError('AUTH_REQUIRED',401);
  if(request.headers.get('x-nexus-account-id')&&request.headers.get('x-nexus-account-id')!==user.id)throw new PaymentError('ACCOUNT_CHANGED',409);
  const key=request.headers.get('idempotency-key');if(!key||!/^[A-Za-z0-9_-]{16,128}$/.test(key))throw new PaymentError('OPERATION_KEY_REQUIRED',428);
  if(!await rateLimit(`checkout:${user.id}`,8,60000))throw new PaymentError('RATE_LIMITED',429);
  const reader=request.body?.getReader();if(!reader)throw new PaymentError('INVALID_BODY',422);
  let raw='',size=0;const decoder=new TextDecoder('utf-8',{fatal:true});
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4096){await reader.cancel();throw new PaymentError('BODY_TOO_LARGE',413);}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}
  let b:Record<string,unknown>;try{b=JSON.parse(raw);}catch{throw new PaymentError('INVALID_BODY',422);}
  if(!b||Array.isArray(b)||Object.keys(b).some(k=>!['productId','planId','billingPeriod','serverId'].includes(k))||Boolean(b.productId)===Boolean(b.planId))throw new PaymentError('INVALID_BODY',422);
  if((b.productId!==undefined&&typeof b.productId!=='string')||(b.planId!==undefined&&typeof b.planId!=='string'))throw new PaymentError('INVALID_BODY',422);
  const serverId=b.serverId??'main';if(typeof serverId!=='string'||!['main','building','pinewood','elderfall'].includes(serverId))throw new PaymentError('INVALID_SERVER',422);
  if(b.billingPeriod!==undefined&&b.billingPeriod!=='MONTHLY')throw new PaymentError('BILLING_POLICY_UNAVAILABLE',422);
  const payloadHash=await intentHash(b);
  const prior=await env.DB.prepare('SELECT payload_hash,order_id,state,response_json FROM checkout_operation_receipts WHERE actor_id=? AND operation_key=?').bind(user.id,key).first<Receipt>();
  if(prior){if(prior.payload_hash!==payloadHash)throw new PaymentError('IDEMPOTENCY_CONFLICT');return receiptReply(prior);}
  const config=env as unknown as {PAYMENT_PROVIDER?:string;PAYMENT_CHECKOUT_URL?:string;PAYMENT_SECRET?:string;PUBLIC_SITE_URL?:string;PAYMENT_DEV_MODE?:string};
  const site=new URL(config.PUBLIC_SITE_URL??'http://invalid.invalid');
  const localDev=config.PAYMENT_DEV_MODE==='true'&&['localhost','127.0.0.1'].includes(site.hostname)&&!site.username&&!site.password;
  let upstream:URL|null=null;
  if(!localDev){
   if(!config.PAYMENT_PROVIDER||!config.PAYMENT_SECRET||!config.PAYMENT_CHECKOUT_URL)throw new PaymentError('PAYMENT_NOT_CONFIGURED',503);
   try{upstream=new URL(config.PAYMENT_CHECKOUT_URL);}catch{throw new PaymentError('PAYMENT_NOT_CONFIGURED',503);}
   if(upstream.protocol!=='https:'||upstream.username||upstream.password||upstream.hash||site.protocol!=='https:'||site.username||site.password)throw new PaymentError('PAYMENT_NOT_CONFIGURED',503);
  }
  const item=await env.DB.prepare(b.productId?"SELECT * FROM products WHERE id=? AND available=1 AND status='AVAILABLE' AND (starts_at IS NULL OR starts_at<=?) AND (ends_at IS NULL OR ends_at>?)":"SELECT * FROM subscription_plans WHERE id=? AND active=1 AND period='MONTHLY'").bind(...(b.productId?[String(b.productId),Date.now(),Date.now()]:[String(b.planId)])).first<Record<string,string|number|null>>();
  if(!item)throw new PaymentError('ITEM_NOT_AVAILABLE',404);
  let products:ProductSnapshot[];
  if(b.productId)products=[{id:String(item.id),type:String(item.type),entitlement_key:String(item.entitlement_key),metadata_json:String(item.metadata_json??'{}')}];
  else products=(await env.DB.prepare('SELECT p.id,p.type,p.entitlement_key,p.metadata_json FROM plan_products pp JOIN products p ON p.id=pp.product_id WHERE pp.plan_id=? ORDER BY p.id').bind(String(item.id)).all<ProductSnapshot>()).results;
  const purchase:PurchaseSnapshot=validateSnapshot({version:1,amountMinor:Number(item.price_minor),currency:String(item.currency),productId:b.productId?String(item.id):null,planId:b.planId?String(item.id):null,products});
  const now=Date.now(),orderId=crypto.randomUUID(),metadata=JSON.stringify({serverId,billingPeriod:b.planId?'MONTHLY':null,purchase});
  const catalogue=b.productId?"EXISTS(SELECT 1 FROM products p WHERE p.id=? AND p.available=1 AND p.status='AVAILABLE' AND p.price_minor=? AND p.currency=? AND p.type=? AND p.entitlement_key=? AND p.metadata_json=? AND (p.starts_at IS NULL OR p.starts_at<=?) AND (p.ends_at IS NULL OR p.ends_at>?))":"EXISTS(SELECT 1 FROM subscription_plans p WHERE p.id=? AND p.active=1 AND p.period='MONTHLY' AND p.price_minor=? AND p.currency=?) AND (SELECT count(*) FROM plan_products WHERE plan_id=?)=?";
  const catalogueArgs=b.productId?[item.id,purchase.amountMinor,purchase.currency,products[0].type,products[0].entitlement_key,products[0].metadata_json,now,now]:[item.id,purchase.amountMinor,purchase.currency,item.id,products.length];
  // Plan members must still be the exact server snapshot when the intent commits.
  const planFence=b.planId?products.map(()=>" AND EXISTS(SELECT 1 FROM plan_products pp JOIN products p ON p.id=pp.product_id WHERE pp.plan_id=? AND p.id=? AND p.type=? AND p.entitlement_key=? AND p.metadata_json=?)").join(''):'';
  const planArgs=b.planId?products.flatMap(p=>[item.id,p.id,p.type,p.entitlement_key,p.metadata_json]):[];
  const result=await env.DB.batch([
   env.DB.prepare(`INSERT INTO orders(id,user_id,product_id,plan_id,amount_minor,currency,status,payment_provider,created_at,metadata_json) SELECT ?,?,?,?,?,?,'PENDING',?,?,? FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.id=? AND u.status='active' AND s.id=? AND s.expires_at>? AND s.remaining_entries>0 AND ${catalogue}${planFence} AND NOT EXISTS(SELECT 1 FROM checkout_operation_receipts WHERE actor_id=? AND operation_key=?)`).bind(orderId,user.id,purchase.productId,purchase.planId,purchase.amountMinor,purchase.currency,localDev?'DEV':config.PAYMENT_PROVIDER!,now,metadata,user.id,readSessionId(request)??'',now,...catalogueArgs,...planArgs,user.id,key),
   env.DB.prepare("INSERT INTO checkout_operation_receipts(actor_id,operation_key,payload_hash,order_id,state,response_json,created_at) SELECT ?,?,?,?,'RESERVED','',? WHERE EXISTS(SELECT 1 FROM orders WHERE id=? AND user_id=?)").bind(user.id,key,payloadHash,orderId,now,orderId,user.id),
   env.DB.prepare("INSERT INTO store_audit_log SELECT ?,?,'ORDER_CREATED','order',?,?,? WHERE changes()>0").bind(crypto.randomUUID(),user.id,orderId,JSON.stringify({itemId:item.id,serverId}),now),
  ]);
  if(!result[0].meta.changes){const raced=await env.DB.prepare('SELECT payload_hash,order_id,state,response_json FROM checkout_operation_receipts WHERE actor_id=? AND operation_key=?').bind(user.id,key).first<Receipt>();if(raced){if(raced.payload_hash!==payloadHash)throw new PaymentError('IDEMPOTENCY_CONFLICT');return receiptReply(raced);}throw new PaymentError('AUTH_OR_CATALOGUE_CHANGED');}
  if(localDev){const answer={orderId,mode:'DEV',message:'Локальный dev-заказ создан. Автовыдача отключена.'};await env.DB.prepare("UPDATE checkout_operation_receipts SET state='DONE',response_json=? WHERE actor_id=? AND operation_key=? AND order_id=? AND state='RESERVED'").bind(JSON.stringify(answer),user.id,key,orderId).run();return response(answer,201);}
  const started=await env.DB.prepare("UPDATE checkout_operation_receipts SET state='STARTED' WHERE actor_id=? AND operation_key=? AND order_id=? AND state='RESERVED' AND EXISTS(SELECT 1 FROM sessions s JOIN users u ON s.user_id=u.id WHERE s.id=? AND u.id=? AND u.status='active' AND s.expires_at>? AND s.remaining_entries>0) RETURNING order_id").bind(user.id,key,orderId,readSessionId(request),user.id,Date.now()).first();if(!started)throw new PaymentError('AUTH_REVOKED',403);
  const uncertain=async(code:string)=>{await env.DB.prepare("UPDATE checkout_operation_receipts SET state='UNCERTAIN' WHERE actor_id=? AND operation_key=? AND state='STARTED'").bind(user.id,key).run();return response({error:code,orderId,state:'UNCERTAIN'},502);};
  let providerResponse:Response;
  try{providerResponse=await fetch(upstream!,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{'content-type':'application/json',authorization:`Bearer ${config.PAYMENT_SECRET}`},body:JSON.stringify({orderId,amountMinor:purchase.amountMinor,currency:purchase.currency,description:`${item.display_name} · ${serverId}`,customer:{id:user.id,email:user.email},returnUrl:`${site.origin}/profile/purchases`})});}catch{return uncertain('PAYMENT_PROVIDER_UNCERTAIN');}
  if(!providerResponse.ok)return uncertain('PAYMENT_PROVIDER_UNCERTAIN');
  const data=await providerResponse.json().catch(()=>null) as {checkoutUrl?:unknown;paymentId?:unknown}|null;
  let url:URL;try{url=new URL(String(data?.checkoutUrl));}catch{return uncertain('INVALID_PROVIDER_RESPONSE');}
  if(url.protocol!=='https:'||url.username||url.password||typeof data?.paymentId!=='string'||!/^[A-Za-z0-9._:-]{1,128}$/.test(data.paymentId))return uncertain('INVALID_PROVIDER_RESPONSE');
  const answer={orderId,checkoutUrl:url.href};
  const saved=await env.DB.batch([
   env.DB.prepare("UPDATE orders SET provider_payment_id=? WHERE id=? AND user_id=? AND status='PENDING' AND provider_payment_id IS NULL RETURNING id").bind(data.paymentId,orderId,user.id),
   env.DB.prepare("UPDATE checkout_operation_receipts SET state='DONE',response_json=? WHERE actor_id=? AND operation_key=? AND order_id=? AND state='STARTED' AND EXISTS(SELECT 1 FROM orders WHERE id=? AND provider_payment_id=?)").bind(JSON.stringify(answer),user.id,key,orderId,orderId,data.paymentId),
  ]);
  if(!saved[0].meta.changes||!saved[1].meta.changes)return uncertain('PAYMENT_BINDING_CONFLICT');
  return response(answer,201);
 }catch(e){const error=e instanceof PaymentError?e:new PaymentError('CHECKOUT_UNAVAILABLE',503);return response({error:error.code},error.status);}
}
