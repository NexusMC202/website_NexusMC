/** Account-scoped payment intent. Persist before dispatch; ambiguous retries reuse it. */
export async function checkoutOperation(payload:Record<string,string>,transport:typeof fetch=fetch,storage:Storage=sessionStorage){
 const identityResponse=await transport('/api/store/checkout',{cache:'no-store'});
 if(!identityResponse.ok)return identityResponse;
 const identity:unknown=await identityResponse.json();if(!identity||typeof identity!=='object'||!('accountId' in identity)||typeof identity.accountId!=='string'||!identity.accountId)throw Error('ACCOUNT_UNAVAILABLE');const accountId=identity.accountId;
 const canonical=JSON.stringify([payload.productId??null,payload.planId??null,payload.billingPeriod??(payload.planId?'MONTHLY':null),payload.serverId??'main']);
 const slot='nexus:checkout:'+JSON.stringify([accountId,canonical]);const saved=storage.getItem(slot);
 let key:string;
 if(saved){const record=JSON.parse(saved);if(!record||record.accountId!==accountId||record.payload!==canonical||typeof record.key!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(record.key)||(record.state!==undefined&&!['PENDING','UNCERTAIN'].includes(record.state)))throw Error('CHECKOUT_RECOVERY_REQUIRED');key=record.key;}
 else{key=crypto.randomUUID();storage.setItem(slot,JSON.stringify({accountId,payload:canonical,key,state:'PENDING'}));}
 try{
 let response:Response;
 if(saved){
  response=await transport('/api/store/checkout?key='+encodeURIComponent(key),{cache:'no-store',headers:{'x-nexus-account-id':accountId}});
  if(response.status!==404&&response.status!==201)return response;
 }else response=new Response(null,{status:404});
 if(response.status===404)response=await transport('/api/store/checkout',{method:'POST',headers:{'content-type':'application/json','idempotency-key':key,'x-nexus-account-id':accountId},body:JSON.stringify(payload)});
 // Headers alone are not a usable receipt. Retain the key through body loss or invalid JSON.
 if(response.status===201){
  const data:unknown=await response.json();
  if(!data||typeof data!=='object'||!('orderId' in data)||typeof data.orderId!=='string'||!data.orderId)throw Error('CHECKOUT_RECOVERY_REQUIRED');
  let valid=false;
  if('checkoutUrl' in data&&typeof data.checkoutUrl==='string'){
   try{const url=new URL(data.checkoutUrl);valid=url.protocol==='https:'&&!url.username&&!url.password;}catch{/* Retain the pending intent. */}
  }else valid='mode' in data&&data.mode==='DEV'&&'message' in data&&typeof data.message==='string'&&!!data.message;
  if(!valid)throw Error('CHECKOUT_RECOVERY_REQUIRED');
  const current=storage.getItem(slot);if(current&&JSON.parse(current).key===key)storage.removeItem(slot);
  return Response.json(data,{status:201,headers:{'Cache-Control':'no-store'}});
 }
 return response;
 }catch{
  // Never overwrite a newer intent or resurrect a concurrently completed journal.
  const current=storage.getItem(slot);if(current&&JSON.parse(current).key===key)storage.setItem(slot,JSON.stringify({accountId,payload:canonical,key,state:'UNCERTAIN'}));
  throw Error('CHECKOUT_RECOVERY_REQUIRED');
 }
}
