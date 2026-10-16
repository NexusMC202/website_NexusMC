import {env} from 'cloudflare:workers';

export class PaymentError extends Error {constructor(public code:string,public status=409){super(code);}}
export type ProductSnapshot={id:string;type:string;entitlement_key:string;metadata_json:string};
export type PurchaseSnapshot={version:1;amountMinor:number;currency:string;productId:string|null;planId:string|null;products:ProductSnapshot[]};
export type PaymentEvent={eventId:string;eventType:'PAID'|'FAILED'|'CANCELED'|'REFUNDED';orderId:string;providerPaymentId:string;amountMinor:number;currency:string};
type Order={id:string;user_id:string;product_id:string|null;plan_id:string|null;status:string;amount_minor:number;currency:string;payment_provider:string;provider_payment_id:string|null;metadata_json:string;settlement_token:string|null};
const id=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9._:-]{1,128}$/.test(v);
export function validatePaymentEvent(v:unknown):PaymentEvent{
 if(!v||typeof v!=='object'||Array.isArray(v))throw new PaymentError('INVALID_EVENT',422);
 const b=v as Record<string,unknown>;
 if(Object.keys(b).sort().join(',')!=='amountMinor,currency,eventId,eventType,orderId,providerPaymentId'||!id(b.eventId)||!id(b.orderId)||!id(b.providerPaymentId)||!['PAID','FAILED','CANCELED','REFUNDED'].includes(String(b.eventType))||!Number.isSafeInteger(b.amountMinor)||Number(b.amountMinor)<=0||typeof b.currency!=='string'||!/^[A-Z]{3}$/.test(b.currency))throw new PaymentError('INVALID_EVENT',422);
 return b as PaymentEvent;
}
export function validateSnapshot(v:unknown):PurchaseSnapshot{
 if(!v||typeof v!=='object'||Array.isArray(v))throw new PaymentError('INTENT_RECONCILIATION_REQUIRED');
 const s=v as PurchaseSnapshot;
 if(Object.keys(s).sort().join(',')!=='amountMinor,currency,planId,productId,products,version'||s.version!==1||!Number.isSafeInteger(s.amountMinor)||s.amountMinor<=0||typeof s.currency!=='string'||!/^[A-Z]{3}$/.test(s.currency)||Boolean(s.productId)===Boolean(s.planId)||!(s.productId===null||id(s.productId))||!(s.planId===null||id(s.planId))||!Array.isArray(s.products)||s.products.length>64||new Set(s.products.map(p=>p?.id)).size!==s.products.length)throw new PaymentError('INTENT_RECONCILIATION_REQUIRED');
 for(const p of s.products){if(!p||Object.keys(p).sort().join(',')!=='entitlement_key,id,metadata_json,type'||!id(p.id)||!id(p.type)||!id(p.entitlement_key)||typeof p.metadata_json!=='string'||p.metadata_json.length>16384)throw new PaymentError('INTENT_RECONCILIATION_REQUIRED');try{const meta=JSON.parse(p.metadata_json);if(!meta||typeof meta!=='object'||Array.isArray(meta))throw Error();if(p.type==='CUSTOM_TAG'&&meta.tagId!==undefined&&!id(meta.tagId))throw Error();}catch{throw new PaymentError('INTENT_RECONCILIATION_REQUIRED');}}
 if(s.productId&&(s.products.length!==1||s.products[0].id!==s.productId))throw new PaymentError('INTENT_RECONCILIATION_REQUIRED');
 return s;
}
export async function applyPaymentEvent(event:PaymentEvent,provider:string,payloadHash:string){
 const db=env.DB,now=Date.now(),eid=crypto.randomUUID();
 const order=await db.prepare('SELECT * FROM orders WHERE id=?').bind(event.orderId).first<Order>();
 if(!order||order.payment_provider!==provider||order.amount_minor!==event.amountMinor||order.currency!==event.currency)throw new PaymentError('ORDER_MISMATCH');
 if(!order.provider_payment_id)throw new PaymentError('PAYMENT_REFERENCE_NOT_BOUND');
 if(order.provider_payment_id!==event.providerPaymentId)throw new PaymentError('PAYMENT_REFERENCE_MISMATCH');
 await db.prepare("INSERT INTO payment_events VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(provider,event_id) DO NOTHING").bind(eid,provider,event.eventId,event.providerPaymentId,event.eventType,payloadHash,now,order.id,'RECEIVED').run();
 const prior=await db.prepare('SELECT * FROM payment_events WHERE provider=? AND event_id=?').bind(provider,event.eventId).first<{id:string;payload_hash:string;status:string;order_id:string;provider_payment_id:string;event_type:string}>();
 if(!prior||prior.payload_hash!==payloadHash||prior.order_id!==order.id||prior.provider_payment_id!==event.providerPaymentId||prior.event_type!==event.eventType)throw new PaymentError('EVENT_REPLAY_CONFLICT');
 if(prior.status==='PROCESSED')return {ok:true,duplicate:true};
 if(event.eventType==='REFUNDED'){
  await db.prepare("UPDATE payment_events SET status='BLOCKED' WHERE provider=? AND event_id=? AND payload_hash=? AND status<>'PROCESSED'").bind(provider,event.eventId,payloadHash).run();
  throw new PaymentError('REFUND_POLICY_UNAPPROVED');
 }
 if(order.status==='PAID'&&!order.settlement_token)throw new PaymentError('SETTLEMENT_RECONCILIATION_REQUIRED');
 if(event.eventType==='PAID'&&order.status!=='PENDING'&&order.status!=='PAID')throw new PaymentError('INVALID_ORDER_TRANSITION');
 const metadata=JSON.parse(order.metadata_json) as {serverId?:string;purchase?:unknown};
 const snapshot=event.eventType==='PAID'&&order.status==='PENDING'?validateSnapshot(metadata.purchase):null;
 if(snapshot&&(snapshot.amountMinor!==order.amount_minor||snapshot.currency!==order.currency||snapshot.productId!==order.product_id||snapshot.planId!==order.plan_id))throw new PaymentError('INTENT_RECONCILIATION_REQUIRED');
 const token=crypto.randomUUID(),subscriptionId=crypto.randomUUID(),end=now+30*86400000;
 const guard='EXISTS(SELECT 1 FROM orders WHERE id=? AND settlement_token=?)';
 const statements:D1PreparedStatement[]=[db.prepare("UPDATE orders SET status=?,paid_at=CASE WHEN ?='PAID' THEN ? ELSE paid_at END,settlement_token=? WHERE id=? AND status='PENDING' AND payment_provider=? AND provider_payment_id=? AND amount_minor=? AND currency=? AND metadata_json=? AND EXISTS(SELECT 1 FROM users u WHERE u.id=orders.user_id AND u.status='active')").bind(event.eventType,event.eventType,now,token,order.id,provider,event.providerPaymentId,event.amountMinor,event.currency,order.metadata_json)];
 const guarded=(sql:string,args:(string|number|null)[])=>db.prepare(sql).bind(...args,order.id,token);
 if(snapshot){
  if(snapshot.planId)statements.push(guarded('INSERT INTO subscriptions(id,user_id,plan_id,status,started_at,current_period_end,cancel_at_period_end,created_at,source_order_id) SELECT ?,?,?,\'ACTIVE\',?,?,0,?,? WHERE '+guard,[subscriptionId,order.user_id,snapshot.planId,now,end,now,order.id]));
  for(const product of snapshot.products){
   const grantId=crypto.randomUUID(),source=snapshot.planId?'SUBSCRIPTION':'PURCHASE',sourceId=snapshot.planId?subscriptionId:order.id,expires=snapshot.planId?end:null;
   statements.push(guarded('INSERT INTO entitlements(id,user_id,type,resource_id,source,source_id,granted_at,expires_at,revoked_at,metadata_json) SELECT ?,?,?,?,?,?,?,?,NULL,? WHERE '+guard,[grantId,order.user_id,product.type,product.id,source,sourceId,now,expires,product.metadata_json]));
   statements.push(guarded('INSERT INTO user_entitlements(id,user_id,entitlement_key,source,expires_at,created_at) SELECT ?,?,?,?,?,? WHERE '+guard,[grantId,order.user_id,product.entitlement_key,source,expires,now]));
   const tag=JSON.parse(product.metadata_json).tagId;
   if(product.type==='CUSTOM_TAG'&&tag)statements.push(guarded('INSERT OR REPLACE INTO user_tags SELECT ?,?,?,?,? WHERE '+guard,[order.user_id,tag,source,expires,now]));
   const kind=product.type==='NAME_DESIGN_TOKEN'?'NICKNAME_DESIGN':product.type==='TAG_DESIGN_TOKEN'?'CUSTOM_TAG':null;
   const serverId=metadata.serverId??'main';if(!['main','building','pinewood','elderfall'].includes(serverId))throw new PaymentError('INTENT_RECONCILIATION_REQUIRED');
   if(kind&&!snapshot.planId){
    statements.push(guarded('INSERT INTO design_credits SELECT ?,?,1,? WHERE '+guard+' ON CONFLICT(user_id,kind) DO UPDATE SET balance=balance+1,updated_at=excluded.updated_at',[order.user_id,kind,now]));
    statements.push(guarded('INSERT INTO server_design_credits SELECT ?,?,?,1,? WHERE '+guard+' ON CONFLICT(user_id,server_id,kind) DO UPDATE SET balance=balance+1,updated_at=excluded.updated_at',[order.user_id,serverId,kind,now]));
   }
   if(product.id==='claim_chunk_test'&&serverId==='main')statements.push(guarded("INSERT INTO delivery_claims(id,user_id,entitlement_id,server_id,status,created_at) SELECT ?,?,?,?,'QUEUED',? WHERE "+guard,[crypto.randomUUID(),order.user_id,order.id,serverId,now]));
   statements.push(guarded("INSERT INTO store_audit_log SELECT ?,?,'ENTITLEMENT_GRANTED','product',?,?,? WHERE "+guard,[crypto.randomUUID(),order.user_id,product.id,JSON.stringify({source,sourceId,expiresAt:expires}),now]));
  }
 }
 statements.push(guarded('INSERT INTO store_audit_log SELECT ?,?,?,\'order\',?,?,? WHERE '+guard,[crypto.randomUUID(),order.user_id,'ORDER_'+event.eventType,order.id,JSON.stringify({providerPaymentId:event.providerPaymentId,eventId:event.eventId}),now]));
 // Acknowledge only a compatible committed transition; each event gets its own atomic receipt.
 const compatible="EXISTS(SELECT 1 FROM orders WHERE id=? AND settlement_token IS NOT NULL AND (settlement_token=? OR status='PAID' OR status=?))";
 statements.push(db.prepare("INSERT INTO store_audit_log SELECT ?,NULL,'PAYMENT_EVENT_ACKNOWLEDGED','order',?,?,? FROM payment_events WHERE provider=? AND event_id=? AND payload_hash=? AND status<>'PROCESSED' AND "+compatible+" ON CONFLICT(id) DO NOTHING").bind('event:'+prior.id,order.id,JSON.stringify({eventId:event.eventId,eventType:event.eventType}),now,provider,event.eventId,payloadHash,order.id,token,event.eventType));
 statements.push(db.prepare("UPDATE payment_events SET status='PROCESSED',processed_at=? WHERE provider=? AND event_id=? AND payload_hash=? AND "+compatible).bind(now,provider,event.eventId,payloadHash,order.id,token,event.eventType));
 await db.batch(statements);
 const saved=await db.prepare('SELECT status FROM payment_events WHERE provider=? AND event_id=?').bind(provider,event.eventId).first<{status:string}>();
 if(saved?.status!=='PROCESSED')throw new PaymentError('ORDER_STATE_CONFLICT');
 return {ok:true,duplicate:false};
}
