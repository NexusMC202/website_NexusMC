import type { WhitelistOutcome, WhitelistTransition } from './whitelistContract';
/** No default network adapter. UNKNOWN/SENDING are never automatically resent. */
export class NicknameIntentError extends Error {
 constructor(public code:string,public status=409){super(code);}
}
type Intent={id:string;user_id:string;operation_key:string;payload_hash:string;issuer_session_id:string;previous_nick:string;requested_nick:string;requested_uuid:string;state:string;version:number;result_code:string};
type Input={userId:string;sessionId:string;previousNick:string;nick:string;uuid:string;key:string};
export type NicknameAdapter={rename(intent:Readonly<WhitelistTransition>):Promise<WhitelistOutcome>};
function fence(row:Pick<Intent,'user_id'|'issuer_session_id'|'previous_nick'>,now:number){
 return {sql:"EXISTS(SELECT 1 FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.id=? AND u.status='active' AND u.minecraft_nick=? AND s.id=? AND s.expires_at>? AND s.remaining_entries>0) AND EXISTS(SELECT 1 FROM user_entitlements e WHERE e.user_id=? AND e.entitlement_key='NICKNAME_CHANGE' AND (e.expires_at IS NULL OR e.expires_at>?))",args:[row.user_id,row.previous_nick,row.issuer_session_id,now,row.user_id,now]};
}
export async function nicknameIntent(db:D1Database,input:Input,adapter?:NicknameAdapter){
 if(!/^[A-Za-z0-9._:-]{8,128}$/.test(input.key)||!input.sessionId||!input.userId||!/^[A-Za-z0-9_]{3,16}$/.test(input.nick)||!/^[A-Za-z0-9_]{3,16}$/.test(input.previousNick)||!/^[a-f0-9]{8}-[a-f0-9]{4}-3[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(input.uuid))throw new NicknameIntentError('INVALID_NICKNAME_INTENT',400);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({nick:input.nick,uuid:input.uuid})))),x=>x.toString(16).padStart(2,'0')).join('');
 const load=()=>db.prepare('SELECT * FROM nickname_change_intents WHERE user_id=? AND operation_key=?').bind(input.userId,input.key).first<Intent>();
 let row=await load();
 if(row && (row.payload_hash!==hash || row.issuer_session_id!==input.sessionId))throw new NicknameIntentError('IDEMPOTENCY_CONFLICT');
 if(!row){
  const now=Date.now(),id=crypto.randomUUID(),f=fence({user_id:input.userId,issuer_session_id:input.sessionId,previous_nick:input.previousNick},now);
  try{await db.batch([
   db.prepare("INSERT INTO nickname_change_intents(id,user_id,operation_key,payload_hash,issuer_session_id,previous_nick,requested_nick,requested_uuid,state,result_code,created_at,updated_at) SELECT ?,?,?,?,?,?,?,?,'RESERVED','RESERVED',?,? WHERE "+f.sql+" AND NOT EXISTS(SELECT 1 FROM users WHERE lower(minecraft_nick)=lower(?) AND id<>?) AND NOT EXISTS(SELECT 1 FROM nickname_change_intents WHERE user_id=? AND operation_key=?)").bind(id,input.userId,input.key,hash,input.sessionId,input.previousNick,input.nick,input.uuid,now,now,...f.args,input.nick,input.userId,input.userId,input.key),
   db.prepare("INSERT INTO user_activity(id,user_id,kind,detail,source,created_at) SELECT ?,?,'nickname_intent',?,'website',? WHERE EXISTS(SELECT 1 FROM nickname_change_intents WHERE id=?)").bind(crypto.randomUUID(),input.userId,id,now,id),
  ]);}catch{throw new NicknameIntentError('NICKNAME_RESERVATION_CONFLICT');}
  row=await load();if(!row)throw new NicknameIntentError('NICKNAME_AUTH_OR_STATE_CHANGED');
  if(row.payload_hash!==hash || row.issuer_session_id!==input.sessionId)throw new NicknameIntentError('IDEMPOTENCY_CONFLICT');
 }
 if(row.state!=='RESERVED')return {operationId:row.id,state:row.state,code:row.result_code};
 if(!adapter){await db.prepare("UPDATE nickname_change_intents SET state='BLOCKED',result_code='PROVIDER_CONTRACT_UNVERIFIED',version=version+1,updated_at=? WHERE id=? AND state='RESERVED' AND version=?").bind(Date.now(),row.id,row.version).run();const saved=await load();return {operationId:row.id,state:saved?.state??'UNKNOWN',code:saved?.result_code??'RECONCILIATION_REQUIRED'};}
 const now=Date.now(),f=fence(row,now);
 const claimed=await db.prepare("UPDATE nickname_change_intents SET state='SENDING',result_code='RECONCILIATION_REQUIRED',version=version+1,updated_at=? WHERE id=? AND version=? AND state='RESERVED' AND "+f.sql+" RETURNING *").bind(now,row.id,row.version,...f.args).first<Intent>();
 if(!claimed)throw new NicknameIntentError('NICKNAME_AUTH_OR_STATE_CHANGED');
 let result:WhitelistOutcome='UNKNOWN';
 const payload=Object.freeze({operationId:claimed.id,subjectId:claimed.user_id,previousNick:claimed.previous_nick,requestedNick:claimed.requested_nick,requestedUuid:claimed.requested_uuid,expectedLocalVersion:claimed.version,requestFingerprint:claimed.payload_hash});
 try{const answer=await adapter.rename(payload);if(['CONFIRMED','REJECTED','UNKNOWN','CONFLICT'].includes(answer))result=answer;}catch{ /* A transport exception does not prove absence of effect. */ }
 await db.prepare('UPDATE nickname_change_intents SET state=?,result_code=?,version=version+1,updated_at=? WHERE id=? AND version=? AND state=\'SENDING\'').bind(result==='CONFLICT'?'UNKNOWN':result,result==='CONFLICT'?'PROVIDER_CONFLICT':result==='UNKNOWN'?'RECONCILIATION_REQUIRED':result,Date.now(),claimed.id,claimed.version).run();
 if(result==='CONFIRMED')await finalizeNicknameIntent(db,claimed.id,claimed.version+1);
 const saved=await load();return {operationId:row.id,state:saved?.state??'UNKNOWN',code:saved?.result_code??'RECONCILIATION_REQUIRED'};
}

/** Recover only a durable confirmed result, never repeat rename or compensate. */
export async function finalizeNicknameIntent(db:D1Database,id:string,version:number){
 const row=await db.prepare("SELECT * FROM nickname_change_intents WHERE id=? AND version=? AND state='CONFIRMED'").bind(id,version).first<Intent>();
 if(!row)throw new NicknameIntentError('RECONCILIATION_VERSION_CONFLICT');
 const now=Date.now(),f=fence(row,now),event=crypto.randomUUID();
 await db.batch([
  db.prepare("UPDATE users SET minecraft_nick=?,minecraft_uuid=? WHERE id=? AND minecraft_nick=? AND "+f.sql+" AND EXISTS(SELECT 1 FROM nickname_change_intents WHERE id=? AND version=? AND state='CONFIRMED')").bind(row.requested_nick,row.requested_uuid,row.user_id,row.previous_nick,...f.args,id,version),
  db.prepare("INSERT INTO user_activity(id,user_id,kind,detail,source,created_at) SELECT ?,?,'nickname',?,'website',? WHERE changes()>0").bind(event,row.user_id,id,now),
  db.prepare("UPDATE nickname_change_intents SET state='FINALIZED',result_code='FINALIZED',version=version+1,updated_at=? WHERE id=? AND version=? AND state='CONFIRMED' AND EXISTS(SELECT 1 FROM user_activity WHERE id=?)").bind(now,id,version,event),
 ]);
 const saved=await db.prepare('SELECT state FROM nickname_change_intents WHERE id=?').bind(id).first<{state:string}>();
 if(saved?.state!=='FINALIZED')throw new NicknameIntentError('RECONCILIATION_AUTH_OR_STATE_CHANGED');
}
