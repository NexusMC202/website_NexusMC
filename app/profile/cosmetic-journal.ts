/** Persistent intent journal, not an authentication source. Credentials never enter storage. */
export type CosmeticOperation='tag'|'name-style'|'name-color'|'active-tag'|'frame'|'background';
export type CosmeticIdentity={accountId:string;sessionBinding:string;resource:string};
type State='SENDING'|'UNKNOWN'|'CONFIRMED'|'CONFLICT'|'PRECONDITION'|'EXPIRED'|'DENIED';
type Entry=CosmeticIdentity&{operation:CosmeticOperation;key:string;payload:string;payloadHash:string;version:null;state:State};
const paths:Record<CosmeticOperation,string>={tag:'/api/profile/tag','name-style':'/api/profile/name-style','name-color':'/api/profile/name-color','active-tag':'/api/profile/cosmetics',frame:'/api/me/cosmetics/frame',background:'/api/me/cosmetics/background'};
const storageKey='nexus.cosmetic.operations.v1';
export class CosmeticOperationError extends Error{constructor(public code:string){super(code);}}
const fail=(code:string):never=>{throw new CosmeticOperationError(code);};
export function canonicalCosmetic(value:unknown):string{
 if(value===null||typeof value==='boolean'||typeof value==='string'||typeof value==='number'&&Number.isFinite(value))return JSON.stringify(value);
 if(Array.isArray(value))return '['+value.map(canonicalCosmetic).join(',')+']';
 if(typeof value!=='object'||!value) return fail('INVALID_PAYLOAD');
 const v=value as Record<string,unknown>,keys=Object.keys(v).sort();
 if(keys.some(k=>/token|secret|password|cookie|authorization|credential|private_key/i.test(k)))return fail('INVALID_PAYLOAD');
 return '{'+keys.map(k=>JSON.stringify(k)+':'+canonicalCosmetic(v[k])).join(',')+'}';
}
export async function cosmeticHash(raw:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),x=>x.toString(16).padStart(2,'0')).join('');}
function identity(value:unknown):CosmeticIdentity{
 const x=value as CosmeticIdentity;
 if(!x||typeof x.accountId!=='string'||!x.accountId||x.accountId.length>128||!/^main:user:/.test(x.resource)||x.resource!=='main:user:'+x.accountId||!/^[a-f0-9]{64}$/.test(x.sessionBinding))return fail('IDENTITY_UNAVAILABLE');
 return {accountId:x.accountId,sessionBinding:x.sessionBinding,resource:x.resource};
}
const same=(a:CosmeticIdentity,b:CosmeticIdentity)=>a.accountId===b.accountId&&a.sessionBinding===b.sessionBinding&&a.resource===b.resource;
type Transport=(url:string,init?:RequestInit)=>Promise<Response>;
type Lock=<T>(name:string,work:()=>Promise<T>)=>Promise<T>;
export class CosmeticJournal{
 constructor(private storage:Pick<Storage,'getItem'|'setItem'>,private transport:Transport,private lock:Lock){}
 private async request(url:string,init:RequestInit={}){
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),8000);
  try{return await this.transport(url,{...init,credentials:'same-origin',cache:'no-store',redirect:'error',signal:abort.signal});}finally{clearTimeout(timer);}
 }
 async verifiedIdentity(){
  try{const r=await this.request('/api/profile/operations');if(!r.ok)return fail('IDENTITY_UNAVAILABLE');return identity(await r.json());}catch{return fail('IDENTITY_UNAVAILABLE');}
 }
 private async check(expected:CosmeticIdentity){if(!same(identity(expected),await this.verifiedIdentity()))return fail('ACCOUNT_CHANGED');}
 private async load():Promise<Entry[]>{
  try{
   const raw=this.storage.getItem(storageKey);if(raw===null)return [];if(raw.length>65536)return fail('JOURNAL_BLOCKED');
   const value=JSON.parse(raw);if(!value||Object.keys(value).sort().join(',')!=='entries,schema'||value.schema!==1||!Array.isArray(value.entries)||value.entries.length>64)return fail('JOURNAL_BLOCKED');
   const unique=new Set<string>();
   for(const e of value.entries){
    identity(e);if(Object.keys(e).sort().join(',')!=='accountId,key,operation,payload,payloadHash,resource,sessionBinding,state,version'||!Object.hasOwn(paths,e.operation)||!/^[A-Za-z0-9._:-]{8,128}$/.test(e.key)||e.version!==null||!['SENDING','UNKNOWN','CONFIRMED','CONFLICT','PRECONDITION','EXPIRED','DENIED'].includes(e.state)||typeof e.payload!=='string'||e.payload.length>8192||canonicalCosmetic(JSON.parse(e.payload))!==e.payload||await cosmeticHash(e.payload)!==e.payloadHash)return fail('JOURNAL_BLOCKED');
    const id=e.accountId+':'+e.operation;if(unique.has(id))return fail('JOURNAL_BLOCKED');unique.add(id);
   }return value.entries;
  }catch{return fail('JOURNAL_BLOCKED');}
 }
 private persist(entries:Entry[]){try{const raw=JSON.stringify({schema:1,entries});if(raw.length>65536)return fail('JOURNAL_BLOCKED');this.storage.setItem(storageKey,raw);}catch{return fail('JOURNAL_BLOCKED');}}
 private async status(e:Entry,entries:Entry[]):Promise<Record<string,unknown>>{
  await this.check(e);
  let r:Response;
  try{r=await this.request('/api/profile/operations?'+new URLSearchParams({operation:e.operation,resource:e.resource,key:e.key,payloadHash:e.payloadHash}),{headers:{'X-Cosmetic-Context':e.accountId+':'+e.sessionBinding}});}catch{e.state='UNKNOWN';this.persist(entries);return fail('UNKNOWN');}
  await this.check(e);
  if(!r.ok){e.state=r.status===409?'CONFLICT':r.status===428?'PRECONDITION':r.status===410?'EXPIRED':r.status===401||r.status===403?'DENIED':'UNKNOWN';this.persist(entries);return fail(e.state);}
  let result:Record<string,unknown>;try{const value=await r.json();if(!value||typeof value!=='object'||Array.isArray(value))throw Error();result=value as Record<string,unknown>;}catch{e.state='UNKNOWN';this.persist(entries);return fail('UNKNOWN');}
  if(result.state!=='CONFIRMED'||result.operation!==e.operation||result.resource!==e.resource||result.key!==e.key||result.payloadHash!==e.payloadHash||!result.result||typeof result.result!=='object'||Array.isArray(result.result)||(result.result as Record<string,unknown>).ok!==true){e.state='UNKNOWN';this.persist(entries);return fail('UNKNOWN');}
  e.state='CONFIRMED';this.persist(entries);return result.result as Record<string,unknown>;
 }
 /** Existing ambiguous intent only queries status; it never issues a second PATCH. */
 async submit(expected:CosmeticIdentity,operation:CosmeticOperation,payload:unknown){
  if(!Object.hasOwn(paths,operation))return fail('INVALID_OPERATION');
  const raw=canonicalCosmetic(payload);if(raw.length>8192)return fail('INVALID_PAYLOAD');
  return this.lock(storageKey,async()=>{
   await this.check(expected);const entries=await this.load(),hash=await cosmeticHash(raw);
   let e=entries.find(x=>x.accountId===expected.accountId&&x.operation===operation);
   if(e){
    if(!same(e,expected))return fail('ACCOUNT_CHANGED');
    if(e.payload===raw)return this.status(e,entries);
    if(e.state!=='CONFIRMED')return fail('PENDING_PAYLOAD_CONFLICT');
    entries.splice(entries.indexOf(e),1);
   }
   if(entries.length>=64)return fail('JOURNAL_BLOCKED');
   e={...identity(expected),operation,key:crypto.randomUUID(),payload:raw,payloadHash:hash,version:null,state:'SENDING'};
   entries.push(e);this.persist(entries);await this.check(e);
   let r:Response;
   try{r=await this.request(paths[operation],{method:'PATCH',headers:{'Content-Type':'application/json','Idempotency-Key':e.key,'X-Cosmetic-Context':e.accountId+':'+e.sessionBinding,'X-Cosmetic-Payload-Hash':e.payloadHash},body:e.payload});}
   catch{e.state='UNKNOWN';this.persist(entries);return this.status(e,entries);}
   await this.check(e);
   if(!r.ok){e.state=r.status===409?'CONFLICT':r.status===428?'PRECONDITION':r.status===410?'EXPIRED':r.status===401||r.status===403?'DENIED':'UNKNOWN';this.persist(entries);return fail(e.state);}
   e.state='UNKNOWN';this.persist(entries);return this.status(e,entries);
  });
 }
}
export function cosmeticOperationMessage(error:unknown,english=false){
 const code=error instanceof CosmeticOperationError?error.code:'UNKNOWN';
 const texts:Record<string,[string,string]>={
 UNKNOWN:['Результат пока не подтверждён. Повторное сохранение проверит статус без повторной отправки.','Result is unconfirmed. Save again to check status without sending again.'],
 CONFLICT:['Конфликт операции. Автоматическая повторная отправка отключена.','Operation conflict. Automatic resubmission is disabled.'],
 PRECONDITION:['Не выполнены условия сохранения. Повторная отправка отключена.','Save prerequisites are missing. Resubmission is disabled.'],
 EXPIRED:['Операция просрочена. Повторная отправка отключена.','Operation expired. Resubmission is disabled.'],
 DENIED:['Сохранение недоступно для текущего аккаунта.','Saving is unavailable for this account.'],
 ACCOUNT_CHANGED:['Сессия изменилась. Перезагрузите страницу; прежняя операция заблокирована.','Session changed. Reload the page; the previous operation is blocked.'],
 PENDING_PAYLOAD_CONFLICT:['Сначала проверьте результат прежнего сохранения с прежними значениями.','Check the previous save using its original values first.'],
 JOURNAL_BLOCKED:['История сохранения повреждена или несовместима. Сохранение заблокировано.','Save history is corrupt or incompatible. Saving is blocked.'],
 IDENTITY_UNAVAILABLE:['Не удалось подтвердить сессию. Сохранение заблокировано.','Session could not be verified. Saving is blocked.'],
 };
 return (texts[code]??texts.UNKNOWN)[english?1:0];
}
