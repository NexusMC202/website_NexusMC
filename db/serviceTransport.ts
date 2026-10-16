export class ServiceTransportError extends Error {constructor(public outcome:'FAILED'|'UNKNOWN',public stage:'url'|'options'|'fetch'|'response'='url',public kind:'TypeError'|'ReferenceError'|'TimeoutError'|'AbortError'|'other'='other'){super(outcome==='UNKNOWN'?'SERVICE_DELIVERY_UNKNOWN':'SERVICE_TRANSPORT_REJECTED');}}
export function approvedServiceURL(value:string|URL,origins:readonly string[]):URL{
 try{const raw=String(value);if(/[\u0000-\u0020\u007f]/.test(raw))throw Error();const url=new URL(raw);
 if(url.protocol!=='https:'||url.username||url.password||url.hash||url.port||!origins.includes(url.origin))throw Error();return url;
 }catch{throw new ServiceTransportError('FAILED');}
}
/** Caller owns durable mutation intent. UNKNOWN must never cause an automatic resend. */
export async function serviceFetch(value:string|URL,init:RequestInit,origins:readonly string[]):Promise<Response>{
 const url=approvedServiceURL(value,origins);const mutation=!['GET','HEAD'].includes((init.method??'GET').toUpperCase());
 let stage:'options'|'fetch'|'response'='options';
 try{const options:RequestInit={...init,redirect:'manual',signal:AbortSignal.timeout(15000)};stage='fetch';const response=await fetch(url.href,options);stage='response';
 if(response.status>=300&&response.status<400)throw Error();if(response.url)approvedServiceURL(response.url,origins);return response;
 }catch(error){const name=error instanceof Error?error.name:'';const kind=name==='TypeError'||name==='ReferenceError'||name==='TimeoutError'||name==='AbortError'?name:'other';throw new ServiceTransportError(mutation?'UNKNOWN':'FAILED',stage,kind);}
}
