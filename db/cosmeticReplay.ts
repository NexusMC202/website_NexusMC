/** Used by the six owner cosmetic selection operations. Credit-only authorization remains closed. */
export function canonical(value:unknown):string{if(value===null||typeof value!=='object')return JSON.stringify(value);if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';const object=value as Record<string,unknown>;return '{'+Object.keys(object).sort().map(k=>JSON.stringify(k)+':'+canonical(object[k])).join(',')+'}';}
export async function digest(value:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,'0')).join('');}
type Fence={predicate:string;bindings:(string|number|null)[]};
export async function cosmeticReplay(db:D1Database,request:Request,userId:string,sessionId:string,operation:'tag'|'name-style'|'name-color'|'active-tag'|'frame'|'background',payload:unknown,response:unknown,fence:Fence,write:(predicate:string,eventId:string)=>D1PreparedStatement[],requestPayload?:unknown){
 if(!['tag','name-style','name-color','active-tag','frame','background'].includes(operation))return Response.json({error:'INVALID_OPERATION'},{status:400});
 const key=request.headers.get('idempotency-key');if(!key||!/^[A-Za-z0-9._:-]{8,128}$/.test(key))return Response.json({error:'IDEMPOTENCY_KEY_REQUIRED'},{status:428});
 const binding=await digest(sessionId),context=request.headers.get('x-cosmetic-context'),claimedHash=request.headers.get('x-cosmetic-payload-hash');
 // Context is a race fence, never authentication; principal still comes from the cookie.
 if(!context)return Response.json({error:'OPERATION_CONTEXT_REQUIRED'},{status:428});
 if(context!==userId+':'+binding)return Response.json({error:'OPERATION_BINDING_CONFLICT'},{status:403});
 const hash=await digest(canonical(claimedHash?requestPayload:payload));
 if(claimedHash&&claimedHash!==hash)return Response.json({error:'IDEMPOTENCY_CONFLICT'},{status:409});
 const resource='main:user:'+userId,execution=crypto.randomUUID(),event=crypto.randomUUID(),now=Date.now();
 type Receipt={issuer_binding:string;payload_hash:string;resource:string;state:string;response_json:string};
 const load=()=>db.prepare('SELECT issuer_binding,payload_hash,resource,state,response_json FROM cosmetic_operation_receipts WHERE actor_id=? AND operation=? AND operation_key=?').bind(userId,operation,key).first<Receipt>();
 const reply=async(row:Receipt)=>{if(row.issuer_binding!==binding||row.resource!==resource)return Response.json({error:'OPERATION_BINDING_CONFLICT'},{status:403});if(row.payload_hash!==hash)return Response.json({error:'IDEMPOTENCY_CONFLICT'},{status:409});const allowed=await db.prepare('SELECT 1 ok FROM users WHERE id=? AND '+fence.predicate).bind(userId,...fence.bindings).first();if(!allowed)return Response.json({error:'COSMETIC_NOT_OWNED_OR_SESSION_REVOKED'},{status:403});if(row.state!=='COMMITTED')return Response.json({error:'COSMETIC_RECONCILIATION_REQUIRED'},{status:409});return Response.json(JSON.parse(row.response_json),{headers:{'cache-control':'no-store'}});};
 try{
 const old=await load();if(old)return await reply(old);
 const guard=fence.predicate+" AND EXISTS(SELECT 1 FROM cosmetic_operation_receipts r WHERE r.actor_id=users.id AND r.operation=? AND r.operation_key=? AND r.execution_id=? AND r.state='RESERVED')";
 // Only fixed enum and quote-free validated key/UUID literals; payload/session values stay bound.
 const guarded=guard.replace('r.operation=?',"r.operation='"+operation+"'").replace('r.operation_key=?',"r.operation_key='"+key+"'").replace('r.execution_id=?',"r.execution_id='"+execution+"'");
 await db.batch([
 db.prepare("INSERT INTO cosmetic_operation_receipts SELECT ?,?,?,?,?,?,'RESERVED',?,?,? FROM users WHERE id=? AND "+fence.predicate+" ON CONFLICT(actor_id,operation,operation_key) DO NOTHING").bind(userId,operation,resource,key,binding,hash,execution,JSON.stringify(response),now,userId,...fence.bindings),
 ...write(guarded,event),
 db.prepare("UPDATE cosmetic_operation_receipts SET state='COMMITTED' WHERE actor_id=? AND operation=? AND operation_key=? AND execution_id=? AND state='RESERVED' AND EXISTS(SELECT 1 FROM user_activity WHERE id=? AND user_id=?)").bind(userId,operation,key,execution,event,userId),
 ]);
 const saved=await load();if(!saved)return Response.json({error:'COSMETIC_NOT_OWNED_OR_SESSION_REVOKED'},{status:403});return await reply(saved);
 }catch{return Response.json({error:'COSMETIC_STORAGE_UNAVAILABLE'},{status:503});}
}
