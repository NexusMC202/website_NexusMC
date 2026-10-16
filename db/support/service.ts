export class SupportError extends Error {
  constructor(public code: string, public status = 400) { super(code); }
}
export type Actor = {id:string; source:'launcher'|'website'};
export type Destination = {botId:string; chatId:string; topicId:string};
export async function digest(value:string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,'0')).join('');
}
export function text(value:unknown,max=4000) {
  if(typeof value!=='string'||!value.trim()||value.length>max||new TextEncoder().encode(value).length>16000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) throw new SupportError('INVALID_TEXT',422);
  return value.trim();
}
export function key(value:unknown) {
  if(typeof value!=='string'||!/^[A-Za-z0-9._:-]{8,128}$/.test(value)) throw new SupportError('IDEMPOTENCY_KEY_REQUIRED',400);
  return value;
}
// Existing-ticket mutations require a positive safe integer. Creation has no prior version.
export function expectedVersion(value:unknown):number {
  if(!Number.isSafeInteger(value)||Number(value)<1)throw new SupportError('INVALID_VERSION',428);
  return Number(value);
}
type Row = Record<string,string|number|null>;
export type UserWriteContext = {userId:string; sessionKind:'website'|'launcher'; sessionKey:string};
export function support(db:D1Database, userWriteContext?:UserWriteContext) {
  const stmt=(sql:string,...args:(string|number|null)[])=>db.prepare(sql).bind(...args);
  // The HTTP boundary supplies server-derived session metadata, never request body claims.
  // Unbound repository instances are used by the separately authenticated bridge and local fixtures.
  function writeFence(actor:Actor,permissions:string[],ticketId:string|null,now:number) {
    if(!userWriteContext)return {sql:'1',args:[] as (string|number|null)[]};
    if(userWriteContext.userId!==actor.id||userWriteContext.sessionKind!==actor.source)throw new SupportError('AUTH_REQUIRED',401);
    const launcher=userWriteContext.sessionKind==='launcher',table=launcher?'launcher_sessions':'sessions',column=launcher?'token_hash':'id';
    return {sql:`EXISTS(SELECT 1 FROM users u JOIN ${table} s ON s.user_id=u.id WHERE u.id=? AND u.status='active' AND s.${column}=? AND s.expires_at>? ${launcher?'':'AND s.remaining_entries>0'}) AND NOT EXISTS(SELECT 1 FROM nexus_rbac_role_assignments r WHERE r.user_id=? AND r.project_id='NEXUS' AND r.revoked_at IS NULL AND r.expires_at>? AND r.role_id<>'User') AND (SELECT count(*) FROM nexus_rbac_role_assignments r WHERE r.user_id=? AND r.project_id='NEXUS' AND r.revoked_at IS NULL AND r.expires_at>?)<=1 AND NOT EXISTS(SELECT 1 FROM nexus_rbac_denies d WHERE d.user_id=? AND d.project_id='NEXUS' AND d.revoked_at IS NULL AND d.expires_at>? AND d.permission_id IN (${['*',...permissions].map(()=>'?').join(',')}) AND (d.resource_id IS NULL OR d.resource_id=?))`,args:[actor.id,userWriteContext.sessionKey,now,actor.id,now,actor.id,now,actor.id,now,'*',...permissions,ticketId]};
  }
  async function audit(actor:string,action:string,ticket:string|null,detail:unknown={}) {
    await stmt('INSERT INTO nexus_support_audit VALUES(?,?,?,?,?,?)',crypto.randomUUID(),actor,action,ticket,JSON.stringify(detail),Date.now()).run();
  }
  async function limit(actor:string,operation:string,max:number,seconds=60) {
    const now=Date.now(), bucket=`${actor}:${operation}:${Math.floor(now/(seconds*1000))}`;
    await stmt('DELETE FROM nexus_support_limits WHERE expires_at<?',now).run();
    const hit=await stmt('INSERT INTO nexus_support_limits VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<? RETURNING hits',bucket,now+seconds*1000,max).first();
    if(!hit)throw new SupportError('RATE_LIMITED',429);
  }
  async function owned(id:string,actor:Actor) {
    const row=await stmt('SELECT * FROM nexus_support_tickets WHERE id=? AND owner_id=?',id,actor.id).first<Row>();
    if(!row)throw new SupportError('TICKET_NOT_FOUND',404);return row;
  }
  async function staff(telegramId:string,manage=false) {
    const row=await stmt("SELECT s.* FROM nexus_support_staff s JOIN users u ON u.id=s.user_id WHERE telegram_id=? AND u.status='active' AND can_reply=1",telegramId).first<Row>();
    if(!row||(manage&&!row.can_manage))throw new SupportError('STAFF_FORBIDDEN',403);return row;
  }
  async function create(actor:Actor,body:Record<string,unknown>,idem:string) {
    const subject=text(body.subject,160),message=text(body.text),category=text(body.category??'general',40);
    const event=`create:${actor.id}:${key(idem)}`,hash=await digest(JSON.stringify({subject,message,category}));
    const prior=await stmt('SELECT ticket_id,request_hash FROM nexus_support_messages WHERE event_id=?',event).first<Row>();
    if(prior){if(prior.request_hash!==hash)throw new SupportError('IDEMPOTENCY_CONFLICT',409);return owned(String(prior.ticket_id),actor);}
    await limit(actor.id,'create',3,3600);
    if(Number((await stmt("SELECT count(*) AS n FROM nexus_support_tickets WHERE owner_id=? AND status<>'closed'",actor.id).first<Row>())?.n)>=5)throw new SupportError('TOO_MANY_OPEN_TICKETS',429);
    const id=await digest(event),mid=await digest(event+':message'),now=Date.now(),fence=writeFence(actor,[],null,now);
    // D1 batch is atomic; deterministic IDs + unique event IDs fence concurrent replays.
    await db.batch([
      stmt(`INSERT INTO nexus_support_tickets SELECT ?,?,?,?,?,'waiting_for_staff',NULL,1,?,?,NULL WHERE (SELECT count(*) FROM nexus_support_tickets WHERE owner_id=? AND status<>'closed')<5 AND ${fence.sql} ON CONFLICT(id) DO NOTHING`,id,actor.id,actor.source,subject,category,now,now,actor.id,...fence.args),
      stmt('INSERT INTO nexus_support_messages(id,ticket_id,author_id,source,body,event_id,request_hash,created_at) SELECT ?,id,?,?,?,?,?,? FROM nexus_support_tickets WHERE id=? AND owner_id=? ON CONFLICT(event_id) DO NOTHING',mid,actor.id,actor.source,message,event,hash,now,id,actor.id),
      stmt('INSERT INTO nexus_support_outbox(id,ticket_id,message_id,available_at,created_at) SELECT id,ticket_id,id,?,? FROM nexus_support_messages WHERE id=? ON CONFLICT(id) DO NOTHING',now,now,mid),
      stmt('INSERT INTO nexus_support_audit SELECT ?,?,?,ticket_id,?,? FROM nexus_support_messages WHERE id=? ON CONFLICT(id) DO NOTHING',await digest('audit:'+event),actor.id,'create','{}',now,mid)
    ]);
    const stored=await stmt('SELECT request_hash FROM nexus_support_messages WHERE event_id=?',event).first<Row>();
    if(!stored)throw new SupportError('TOO_MANY_OPEN_TICKETS',429);if(stored.request_hash!==hash)throw new SupportError('IDEMPOTENCY_CONFLICT',409);
    return owned(id,actor);
  }
  async function list(actor:Actor,before?:string) {
    await limit(actor.id,'read',60);
    let time=Number.MAX_SAFE_INTEGER,id='~';
    if(before){const match=before.match(/^(\d{1,16}):([a-f0-9]{64})$/);if(!match)throw new SupportError('INVALID_CURSOR',422);time=Number(match[1]);id=match[2];}
    const rows=await stmt('SELECT * FROM nexus_support_tickets WHERE owner_id=? AND (created_at<? OR (created_at=? AND id<?)) ORDER BY created_at DESC,id DESC LIMIT 21',actor.id,time,time,id).all<Row>();
    const last=rows.results[19];return {accountId:actor.id,tickets:rows.results.slice(0,20),nextCursor:rows.results.length>20?`${last.created_at}:${last.id}`:null};
  }
  async function history(actor:Actor,id:string,after=0) {
    const ticket=await owned(id,actor);await limit(actor.id,'read',60);
    const messages=await stmt('SELECT m.id,m.sequence,m.body,m.source,m.author_id,m.created_at,o.state AS delivery FROM nexus_support_messages m LEFT JOIN nexus_support_outbox o ON o.message_id=m.id WHERE m.ticket_id=? AND m.sequence>? ORDER BY m.sequence LIMIT 51',id,after).all<Row>();
    const deliveries=await stmt('SELECT message_id AS id,state AS delivery FROM nexus_support_outbox WHERE ticket_id=? ORDER BY created_at DESC LIMIT 200',id).all<Row>();
    const items=messages.results.slice(0,50);return {ticket,messages:items,deliveries:deliveries.results,nextCursor:items.at(-1)?.sequence??after,hasMore:messages.results.length>50};
  }
  async function message(actor:Actor,id:string,body:Record<string,unknown>,idem:string) {
    const ticket=await owned(id,actor),value=text(body.text),event=`message:${actor.id}:${id}:${key(idem)}`;
    const expected=expectedVersion(body.version);
    const hash=await digest(JSON.stringify({text:value,version:expected}));
    const prior=await stmt('SELECT * FROM nexus_support_messages WHERE event_id=?',event).first<Row>();
    if(prior){if(prior.request_hash!==hash)throw new SupportError('IDEMPOTENCY_CONFLICT',409);return prior;}
    if(Number(ticket.version)!==expected)throw new SupportError('VERSION_CONFLICT',409);
    if(ticket.status==='closed')throw new SupportError('TICKET_CLOSED',409);await limit(actor.id,'message',20);
    const mid=await digest(event),now=Date.now(),fence=writeFence(actor,['ticket.reply','ticket.version.check'],id,now);
    await db.batch([
      stmt(`INSERT INTO nexus_support_messages(id,ticket_id,author_id,source,body,event_id,request_hash,created_at) SELECT ?,id,?,?,?,?,?,? FROM nexus_support_tickets WHERE id=? AND owner_id=? AND version=? AND status<>'closed' AND ${fence.sql} ON CONFLICT(event_id) DO NOTHING`,mid,actor.id,actor.source,value,event,hash,now,id,actor.id,expected,...fence.args),
      stmt('INSERT INTO nexus_support_outbox(id,ticket_id,message_id,available_at,created_at) SELECT id,ticket_id,id,?,? FROM nexus_support_messages WHERE id=? ON CONFLICT(id) DO NOTHING',now,now,mid),
      stmt("UPDATE nexus_support_tickets SET status='waiting_for_staff',updated_at=?,version=version+1 WHERE id=? AND status<>'closed' AND EXISTS(SELECT 1 FROM nexus_support_messages WHERE id=? AND request_hash=?) AND NOT EXISTS(SELECT 1 FROM nexus_support_audit WHERE id=?)",now,id,mid,hash,await digest('audit:'+event)),
      stmt('INSERT INTO nexus_support_audit SELECT ?,?,?,ticket_id,?,? FROM nexus_support_messages WHERE id=? ON CONFLICT(id) DO NOTHING',await digest('audit:'+event),actor.id,'message','{}',now,mid)
    ]);
    const row=await stmt('SELECT * FROM nexus_support_messages WHERE event_id=?',event).first<Row>();
    if(!row)throw new SupportError('VERSION_CONFLICT',409);if(row.request_hash!==hash)throw new SupportError('IDEMPOTENCY_CONFLICT',409);return row;
  }
  async function status(actor:Actor,id:string,close:boolean,version:number) {
    version=expectedVersion(version);
    const ticket=await owned(id,actor);
    if(Number(ticket.version)!==version)throw new SupportError('VERSION_CONFLICT',409);
    if(close&&ticket.status==='closed')return ticket;
    if(!close&&ticket.status!=='closed')return ticket;
    if(!close&&Number((await stmt("SELECT count(*) AS n FROM nexus_support_tickets WHERE owner_id=? AND status<>'closed'",actor.id).first<Row>())?.n)>=5)throw new SupportError('TOO_MANY_OPEN_TICKETS',429);
    await limit(actor.id,'status',20);
    const now=Date.now(),state=close?'closed':'waiting_for_staff',fence=writeFence(actor,[close?'ticket.close':'ticket.reopen','ticket.version.check'],id,now);
    const changed=await db.batch([
      stmt(`UPDATE nexus_support_tickets SET status=?,closed_at=?,version=version+1,updated_at=? WHERE id=? AND owner_id=? AND version=? AND (?=1 OR (SELECT count(*) FROM nexus_support_tickets WHERE owner_id=? AND status<>'closed')<5) AND ${fence.sql} RETURNING *`,state,close?now:null,now,id,actor.id,version,Number(close),actor.id,...fence.args),
      stmt('INSERT INTO nexus_support_audit SELECT ?,?,?,id,?,? FROM nexus_support_tickets WHERE id=? AND owner_id=? AND version=? AND status=? AND changes()>0 ON CONFLICT(id) DO NOTHING',await digest(`status:${actor.id}:${id}:${version}:${state}`),actor.id,close?'close':'reopen','{}',now,id,actor.id,version+1,state)
    ]);
    const row=changed[0].results[0];if(!row)throw new SupportError('VERSION_CONFLICT',409);return row;
  }
  async function claim(destination:Destination,requestId=crypto.randomUUID()) {
    const now=Date.now();
    await stmt('DELETE FROM nexus_support_claims WHERE created_at<?',now-86400000).run();
    await stmt('INSERT INTO nexus_support_claims VALUES(?,?,NULL,?) ON CONFLICT(request_id) DO NOTHING',key(requestId),crypto.randomUUID(),now).run();
    const receipt=await stmt('SELECT * FROM nexus_support_claims WHERE request_id=?',requestId).first<Row>();
    const token=String(receipt!.lease_token);
    await stmt("UPDATE nexus_support_outbox SET state='uncertain',error_code='DISPATCH_INTERRUPTED',lease_token=NULL,lease_until=NULL WHERE state='dispatching' AND lease_until<=?",now).run();
    await stmt("UPDATE nexus_support_outbox SET state='failed',lease_token=NULL,lease_until=NULL,error_code='ATTEMPTS_EXHAUSTED' WHERE state='leased' AND lease_until<=? AND attempts>=8",now).run();
    await db.batch([
      stmt("UPDATE nexus_support_outbox SET state='leased',lease_token=?,lease_until=?,attempts=attempts+1 WHERE EXISTS(SELECT 1 FROM nexus_support_claims WHERE request_id=? AND task_id IS NULL) AND id=(SELECT o.id FROM nexus_support_outbox o JOIN nexus_support_messages m ON m.id=o.message_id WHERE ((o.state='pending' AND o.available_at<=?) OR (o.state='leased' AND o.lease_until<=?)) AND o.attempts<8 AND NOT EXISTS(SELECT 1 FROM nexus_support_outbox earlier JOIN nexus_support_messages em ON em.id=earlier.message_id WHERE earlier.ticket_id=o.ticket_id AND em.sequence<m.sequence AND earlier.state<>'delivered') ORDER BY m.sequence LIMIT 1)",token,now+60000,requestId,now,now),
      stmt("UPDATE nexus_support_claims SET task_id=coalesce((SELECT id FROM nexus_support_outbox WHERE lease_token=?),'empty') WHERE request_id=? AND task_id IS NULL",token,requestId)
    ]);
    const row=await stmt("SELECT * FROM nexus_support_outbox WHERE lease_token=? AND state='leased' AND lease_until>?",token,now).first<Row>();
    if(!row)return {tasks:[],pollAfterMs:3000};
    const content=await stmt('SELECT m.body,t.subject,t.category FROM nexus_support_messages m JOIN nexus_support_tickets t ON t.id=m.ticket_id WHERE m.id=?',String(row.message_id)).first();
    return {tasks:[{...row,destination,content}],pollAfterMs:0};
  }
  async function begin(id:string,token:string) {
    const row=await stmt("UPDATE nexus_support_outbox SET state='dispatching' WHERE id=? AND state='leased' AND lease_token=? AND lease_until>? RETURNING id",id,token,Date.now()).first();
    if(!row)throw new SupportError('LEASE_LOST',409);return {ok:true};
  }
  async function result(id:string,body:Record<string,unknown>,destination:Destination) {
    const row=await stmt('SELECT * FROM nexus_support_outbox WHERE id=?',id).first<Row>();
    if(!row)throw new SupportError('TASK_NOT_FOUND',404);
    if(row.state==='delivered'&&body.outcome==='delivered'&&String(row.telegram_message_id)===String(body.messageId))return {ok:true};
    if(row.lease_token!==body.leaseToken||Number(row.lease_until)<=Date.now()||!['dispatching','leased'].includes(String(row.state)))throw new SupportError('LEASE_LOST',409);
    const outcome=body.outcome;
    if(!['delivered','retry','uncertain','failed'].includes(String(outcome)))throw new SupportError('INVALID_OUTCOME',422);
    if(outcome==='delivered'&&!/^\d+$/.test(String(body.messageId)))throw new SupportError('INVALID_MESSAGE_ID',422);
    const state=outcome==='retry'?(Number(row.attempts)>=8?'failed':'pending'):String(outcome);
    const delay=Math.max(1000,Math.min(3600000,Number(body.retryAfterMs)||3000*2**Number(row.attempts)));
    const changes=[stmt('UPDATE nexus_support_outbox SET state=?,available_at=?,telegram_message_id=?,error_code=?,lease_token=NULL,lease_until=NULL WHERE id=? AND lease_token=? AND lease_until>?',state,Date.now()+delay,outcome==='delivered'?String(body.messageId):null,outcome==='delivered'?null:String(body.errorCode??'DELIVERY_FAILED').slice(0,64),id,String(body.leaseToken),Date.now())];
    if(outcome==='delivered')changes.push(stmt("INSERT INTO nexus_support_bindings SELECT ?,?,?,?,ticket_id,id FROM nexus_support_outbox WHERE id=? AND state='delivered' ON CONFLICT(task_id) DO NOTHING",destination.botId,destination.chatId,destination.topicId,String(body.messageId),id));
    const applied=await db.batch(changes);if(!applied[0].meta.changes)throw new SupportError('LEASE_LOST',409);return {ok:true};
  }
  async function event(body:Record<string,unknown>,destination:Destination) {
    const eventId=key(body.eventId),telegramId=String(body.actorId),value=text(body.text),hash=await digest(JSON.stringify(body));
    if(String(body.chatId)!==destination.chatId||String(body.topicId)!==destination.topicId)throw new SupportError('CHAT_FORBIDDEN',403);
    const member=await staff(telegramId,Boolean(body.action));
    const previous=await stmt('SELECT * FROM nexus_support_events WHERE event_id=?',eventId).first<Row>();
    if(previous){if(previous.request_hash!==hash)throw new SupportError('EVENT_CONFLICT',409);return JSON.parse(String(previous.result_json));}
    const binding=await stmt('SELECT ticket_id FROM nexus_support_bindings WHERE bot_id=? AND chat_id=? AND topic_id=? AND telegram_message_id=?',destination.botId,destination.chatId,destination.topicId,String(body.replyToMessageId)).first<Row>();
    if(!binding)throw new SupportError('BINDING_NOT_FOUND',404);
    if(body.action){
      if(!['assign','close','reopen'].includes(String(body.action)))throw new SupportError('INVALID_ACTION',422);
      const now=Date.now(),ticketId=String(binding.ticket_id),reply={ticketId,action:body.action};
      await db.batch([
        stmt("UPDATE nexus_support_tickets SET assigned_user_id=CASE WHEN ?='assign' THEN ? ELSE assigned_user_id END,status=CASE WHEN ?='close' THEN 'closed' WHEN ?='reopen' THEN 'waiting_for_staff' ELSE status END,closed_at=CASE WHEN ?='close' THEN ? WHEN ?='reopen' THEN NULL ELSE closed_at END,version=version+1,updated_at=? WHERE id=? AND NOT EXISTS(SELECT 1 FROM nexus_support_events WHERE event_id=?)",String(body.action),String(member.user_id),String(body.action),String(body.action),String(body.action),now,String(body.action),now,ticketId,eventId),
        stmt('INSERT INTO nexus_support_events VALUES(?,?,?,?) ON CONFLICT(event_id) DO NOTHING',eventId,hash,JSON.stringify(reply),now),
        stmt('INSERT INTO nexus_support_audit VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',await digest('audit:'+eventId),String(member.user_id),String(body.action),ticketId,JSON.stringify({eventId}),now)
      ]);
      const saved=await stmt('SELECT request_hash FROM nexus_support_events WHERE event_id=?',eventId).first<Row>();if(saved?.request_hash!==hash)throw new SupportError('EVENT_CONFLICT',409);return reply;
    }
    const id=await digest('telegram:'+eventId),now=Date.now(),reply={messageId:id,ticketId:binding.ticket_id};
    const ticket=await stmt('SELECT status FROM nexus_support_tickets WHERE id=?',String(binding.ticket_id)).first<Row>();
    if(ticket?.status==='closed')throw new SupportError('TICKET_CLOSED',409);
    await limit(String(member.user_id),'staff',60);
    await db.batch([
      stmt("INSERT INTO nexus_support_messages(id,ticket_id,author_id,source,body,event_id,request_hash,created_at) SELECT ?,id,?,'telegram',?,?,?,? FROM nexus_support_tickets WHERE id=? AND status<>'closed' ON CONFLICT(event_id) DO NOTHING",id,String(member.user_id),value,eventId,hash,now,String(binding.ticket_id)),
      stmt("UPDATE nexus_support_tickets SET status='waiting_for_user',updated_at=?,version=version+1 WHERE id=? AND status<>'closed' AND EXISTS(SELECT 1 FROM nexus_support_messages WHERE id=? AND request_hash=?) AND NOT EXISTS(SELECT 1 FROM nexus_support_audit WHERE id=?)",now,String(binding.ticket_id),id,hash,await digest('audit:'+eventId)),
      stmt('INSERT INTO nexus_support_events SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM nexus_support_messages WHERE id=?) ON CONFLICT(event_id) DO NOTHING',eventId,hash,JSON.stringify(reply),now,id),
      stmt('INSERT INTO nexus_support_audit SELECT ?,?,?,ticket_id,?,? FROM nexus_support_messages WHERE id=? ON CONFLICT(id) DO NOTHING',await digest('audit:'+eventId),String(member.user_id),'staff_reply',JSON.stringify({eventId}),now,id)
    ]);
    const stored=await stmt('SELECT * FROM nexus_support_events WHERE event_id=?',eventId).first<Row>();
    if(!stored)throw new SupportError('TICKET_CLOSED',409);if(stored.request_hash!==hash)throw new SupportError('EVENT_CONFLICT',409);
    return reply;
  }
  async function reconcile(id:string,body:Record<string,unknown>,destination:Destination) {
    const member=await staff(String(body.actorId),true);
    const eventId=body.eventId?key(body.eventId):crypto.randomUUID(),hash=await digest(JSON.stringify({id,...body}));
    const prior=await stmt('SELECT * FROM nexus_support_events WHERE event_id=?',eventId).first<Row>();
    if(prior){if(prior.request_hash!==hash)throw new SupportError('EVENT_CONFLICT',409);return JSON.parse(String(prior.result_json));}
    if(!['retry','delivered'].includes(String(body.outcome)))throw new SupportError('INVALID_OUTCOME',422);
    const completed=await stmt('SELECT state,telegram_message_id FROM nexus_support_outbox WHERE id=?',id).first<Row>();
    if(body.outcome==='delivered'&&completed?.state==='delivered'&&completed.telegram_message_id===String(body.messageId))return {ok:true};
    const row=await stmt("SELECT * FROM nexus_support_outbox WHERE id=? AND state IN ('uncertain','failed')",id).first<Row>();
    if(!row){const replay=await stmt('SELECT * FROM nexus_support_events WHERE event_id=?',eventId).first<Row>();if(replay){if(replay.request_hash!==hash)throw new SupportError('EVENT_CONFLICT',409);return JSON.parse(String(replay.result_json));}throw new SupportError('NOT_UNCERTAIN',409);}
    if(row.state==='failed'&&body.outcome!=='retry')throw new SupportError('INVALID_OUTCOME',422);
    if(body.outcome==='delivered'&&!/^\d+$/.test(String(body.messageId)))throw new SupportError('INVALID_MESSAGE_ID',422);
    await db.batch([
      stmt("UPDATE nexus_support_outbox SET state=?,attempts=0,available_at=?,telegram_message_id=?,error_code=NULL,resolution_event=? WHERE id=? AND state=?",body.outcome==='retry'?'pending':'delivered',Date.now(),body.outcome==='delivered'?String(body.messageId):null,eventId,id,String(row.state)),
      stmt('INSERT INTO nexus_support_events SELECT ?,?,?,? FROM nexus_support_outbox WHERE id=? AND resolution_event=? ON CONFLICT(event_id) DO NOTHING',eventId,hash,JSON.stringify({ok:true}),Date.now(),id,eventId),
      stmt('INSERT INTO nexus_support_audit SELECT ?,?,?,ticket_id,?,? FROM nexus_support_outbox WHERE id=? AND resolution_event=? ON CONFLICT(id) DO NOTHING',await digest('audit:'+eventId),String(member.user_id),'reconcile',JSON.stringify({taskId:id,outcome:body.outcome}),Date.now(),id,eventId),
      ...(body.outcome==='delivered'?[stmt('INSERT INTO nexus_support_bindings SELECT ?,?,?,?,ticket_id,id FROM nexus_support_outbox WHERE id=? AND resolution_event=? ON CONFLICT(task_id) DO NOTHING',destination.botId,destination.chatId,destination.topicId,String(body.messageId),id,eventId)]:[])
    ]);
    const stored=await stmt('SELECT request_hash FROM nexus_support_events WHERE event_id=?',eventId).first<Row>();if(!stored)throw new SupportError('NOT_UNCERTAIN',409);if(stored.request_hash!==hash)throw new SupportError('EVENT_CONFLICT',409);return {ok:true};
  }
  return {create,list,history,message,status,claim,begin,result,event,reconcile,limit,audit};
}
