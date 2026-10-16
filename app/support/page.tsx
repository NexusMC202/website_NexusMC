'use client';
import Link from 'next/link';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useI18n} from '../i18n/provider';
import './support.css';
type Ticket={id:string;subject:string;status:string;version:number};
type Message={id:string;sequence:number;body:string;source:string;delivery:string|null};
type TicketList={accountId:string;tickets:Ticket[];nextCursor:string|number|null};
type History={ticket:Ticket;messages:Message[];deliveries:{id:string;delivery:string}[];nextCursor:number;hasMore:boolean};
function mergeHistory(old:Message[],result:History){const rows=new Map(old.map(m=>[m.id,m]));for(const m of result.messages)rows.set(m.id,m);for(const d of result.deliveries??[]){const m=rows.get(d.id);if(m)rows.set(d.id,{...m,delivery:d.delivery});}return [...rows.values()].sort((a,b)=>a.sequence-b.sequence);}
async function syncSentHistory(sent:Message,after:number,read:(after:number)=>Promise<History>,publish:(data:History)=>void){
 publish({messages:[sent],deliveries:[],nextCursor:after,hasMore:false,ticket:{} as Ticket});
 let cursor=after;
 while(true){
  const data=await read(cursor);publish(data);
  const next=Math.max(cursor,data.nextCursor);
  if(!data.hasMore)return next;
  if(next===cursor)throw new Error('INVALID_HISTORY_CURSOR');
  cursor=next;
 }
}
class RequestError extends Error {constructor(public status:number,public code:string){super(code);}}
export default function SupportPage(){
 const {locale}=useI18n(),en=locale==='en';const label=(ru:string,english:string)=>en?english:ru;
 const statusLabel=(value:string)=>({open:label('Открыто','Open'),waiting_for_staff:label('Ожидает поддержки','Awaiting support'),waiting_for_user:label('Ожидает вашего ответа','Awaiting your reply'),closed:label('Закрыто','Closed'),pending:label('В очереди доставки','Queued for delivery'),leased:label('В очереди доставки','Queued for delivery'),dispatching:label('Доставляется','Delivering'),delivered:label('Доставлено поддержке','Delivered to support'),uncertain:label('Доставка проверяется сотрудником','Delivery under review'),failed:label('Доставка требует внимания сотрудника','Delivery needs staff attention')}[value]??value);
 const [tickets,setTickets]=useState<Ticket[]>([]),[ticket,setTicket]=useState<Ticket|null>(null),[messages,setMessages]=useState<Message[]>([]);
 const [subject,setSubject]=useState(''),[draft,setDraft]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[loggedOut,setLoggedOut]=useState(false),[notice,setNotice]=useState('');
 const cursor=useRef(0),pending=useRef<{path:string;body:string;key:string}|null>(null),epoch=useRef(0),selected=useRef('');
 const [nextList,setNextList]=useState<string|number|null>(null);
 const [reload,setReload]=useState(0);const expanded=useRef(false);
 const owner=useRef('');
 const request=useCallback(async<T,>(path:string,body?:unknown,idem?:string,signal?:AbortSignal):Promise<T>=>{
  const timeout=AbortSignal.timeout(15000);const response=await fetch('/api/v1/support/'+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',signal:signal?AbortSignal.any([signal,timeout]):timeout,
   headers:body===undefined?{}:{'Content-Type':'application/json','X-Nexus-CSRF':'1',...(idem?{'Idempotency-Key':idem}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  const data:unknown=await response.json();if(!data||typeof data!=='object')throw new RequestError(502,'INVALID_RESPONSE');if(!response.ok)throw new RequestError(response.status,'code' in data?String(data.code):'REQUEST_FAILED');return data as T;
 },[]);
 const fail=useCallback((e:unknown)=>{
  if(e instanceof DOMException&&e.name==='AbortError')return;
  if(e instanceof RequestError&&e.status===401){setLoggedOut(true);setTickets([]);setMessages([]);setTicket(null);}
  if(e instanceof RequestError&&[409,428].includes(e.status)){setError(en?'The ticket changed. Refresh its history, then confirm sending again. Your draft is kept.':'Обращение изменилось. Обновите историю и подтвердите отправку снова. Черновик сохранён.');return;}
  setError(en?'Unable to complete the request. Your draft is kept; retry safely.':'Не удалось выполнить запрос. Черновик сохранён; повторите отправку.');
 },[en]);
 useEffect(()=>{
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>;let stopped=false,delay=5000;const generation=++epoch.current;
  async function poll(){
   if(stopped||document.hidden){if(!stopped)timer=setTimeout(poll,5000);return;}
   try{
    const list=await request<TicketList>('tickets',undefined,undefined,controller.signal);if(stopped||generation!==epoch.current)return;
    if(owner.current&&owner.current!==list.accountId){selected.current='';cursor.current=0;pending.current=null;expanded.current=false;setTicket(null);setMessages([]);setDraft('');setSubject('');}
    owner.current=list.accountId;
    setTickets(old=>expanded.current?[...list.tickets,...old.filter(row=>!list.tickets.some(t=>t.id===row.id))]:list.tickets);if(!expanded.current)setNextList(list.nextCursor);setLoggedOut(false);
    const id=selected.current;
    if(id){const result=await request<History>(`tickets/${id}/messages?after=${cursor.current}`,undefined,undefined,controller.signal);
     if(!stopped&&selected.current===id){setTicket(result.ticket);setMessages(old=>mergeHistory(old,result));cursor.current=result.nextCursor;delay=result.hasMore?50:5000;}}
    setError('');setLoading(false);delay=Math.min(delay,5000);
   }catch(e){if(!stopped){fail(e);setLoading(false);if(e instanceof RequestError&&e.status===401)return;delay=Math.min(60000,delay*2);}}
   if(!stopped)timer=setTimeout(poll,delay);
  }
  void poll();return()=>{stopped=true;controller.abort();clearTimeout(timer);};
 },[request,fail,reload]);
 async function choose(row:Ticket){selected.current=row.id;cursor.current=0;setTicket(row);setMessages([]);setLoading(true);setError('');
  try{const data=await request<History>(`tickets/${row.id}/messages`);if(selected.current===row.id){setTicket(data.ticket);setMessages(data.messages);cursor.current=data.nextCursor;}}
  catch(e){fail(e);}finally{setLoading(false);}
 }
 async function send(create:boolean){
  if(busy)return;const path=create?'tickets':`tickets/${ticket?.id}/messages`;
  const value=create?{subject,category:'general',text:draft}:{text:draft,version:pending.current?JSON.parse(pending.current.body).version:ticket?.version};const body=JSON.stringify(value);
  if(pending.current&&(pending.current.path!==path||pending.current.body!==body)){setError(label('Повторите предыдущую отправку без изменения текста.','Retry the previous submission without changing its text.'));return;}
  if(!pending.current)pending.current={path,body,key:crypto.randomUUID()};setBusy(true);setError('');
  try{const result=await request<Ticket|Message>(path,value,pending.current.key);pending.current=null;setDraft('');setNotice(label('Сохранено в NEXUS. Ожидает ответа поддержки.','Saved to NEXUS. Awaiting support.'));
   if(create){const row=result as Ticket;setTickets(old=>[row,...old.filter(t=>t.id!==row.id)]);await choose(row);}else if(ticket){
    const id=ticket.id,after=cursor.current;
    const next=await syncSentHistory(result as Message,after,a=>request<History>(`tickets/${id}/messages?after=${a}`),data=>{
     if(selected.current!==id)return;
     setMessages(old=>mergeHistory(old,data));
     if(data.ticket.id)setTicket(old=>old&&old.id===id&&old.version>data.ticket.version?old:data.ticket);
    });
    if(selected.current===id)cursor.current=Math.max(cursor.current,next);
   }}
  catch(e){if(e instanceof RequestError&&[400,401,404,409,413,422,428].includes(e.status))pending.current=null;fail(e);}finally{setBusy(false);}
 }
 async function changeStatus(){if(!ticket||busy)return;setBusy(true);try{const row=await request<Ticket>(`tickets/${ticket.id}/${ticket.status==='closed'?'reopen':'close'}`,{version:ticket.version});setTicket(row);setTickets(old=>old.map(item=>item.id===row.id?row:item));}catch(e){fail(e);}finally{setBusy(false);}}
 async function more(){if(!nextList)return;setBusy(true);try{const data=await request<TicketList>('tickets?cursor='+encodeURIComponent(String(nextList)));expanded.current=true;setTickets(old=>[...old,...data.tickets.filter(row=>!old.some(t=>t.id===row.id))]);setNextList(data.nextCursor);}catch(e){fail(e);}finally{setBusy(false);}}
 return <main id="nx-content" className="support-page"><header><p>NEXUS / SUPPORT</p><h1>{label('Мы на связи.','We are here.')}</h1><p>{label('Один аккаунт. Вся история помощи — здесь и в лаунчере.','One account. Your support history here and in the launcher.')}</p></header>
 {loggedOut?<p role="alert"><Link href="/login">{label('Войти в аккаунт','Sign in')}</Link> · <Link href="/login">{label('Помощь со входом и восстановлением пароля','Sign-in and password recovery')}</Link></p>:<div className="support-columns">
 <aside aria-label={label('Обращения','Tickets')}><button type="button" disabled={busy} onClick={()=>{selected.current='';setTicket(null);setMessages([]);cursor.current=0;}}>{label('Новое обращение','New ticket')}</button>
 {!loading&&!tickets.length&&<p>{label('Пока нет обращений.','No tickets yet.')}</p>}
 {tickets.map(row=><button type="button" key={row.id} aria-pressed={ticket?.id===row.id} disabled={busy} onClick={()=>void choose(row)}><strong>{row.subject}</strong><span>{statusLabel(row.status)}</span></button>)}
 {nextList&&<button disabled={busy} onClick={()=>void more()}>{label('Ещё обращения','More tickets')}</button>}</aside>
 <section aria-label={label('Переписка','Conversation')} aria-busy={loading||busy}>
 <h2>{ticket?.subject??label('Расскажите, что случилось','Tell us what happened')}</h2>
 {ticket&&<p>{statusLabel(ticket.status)} <button disabled={busy} onClick={()=>void changeStatus()}>{ticket.status==='closed'?label('Открыть снова','Reopen'):label('Закрыть обращение','Close ticket')}</button></p>}
 <ol className="support-history" aria-label={label('История сообщений','Message history')}>{messages.map(m=><li key={m.id}><strong>{m.source==='telegram'?label('Поддержка','Support'):label('Вы','You')}</strong><p>{m.body}</p><small>{m.delivery?statusLabel(m.delivery):label('Сохранено','Saved')}</small></li>)}</ol>
 <form onSubmit={e=>{e.preventDefault();void send(!ticket);}}>
 {!ticket&&<label>{label('Тема','Subject')}<input required maxLength={160} value={subject} disabled={busy} onChange={e=>setSubject(e.target.value)}/></label>}
 <label>{label('Сообщение','Message')}<textarea required maxLength={4000} value={draft} disabled={busy||ticket?.status==='closed'} onChange={e=>setDraft(e.target.value)}/></label>
 <button type="submit" disabled={busy||!draft.trim()||ticket?.status==='closed'}>{busy?label('Сохраняем…','Saving…'):label('Отправить','Send')}</button>
 </form></section></div>}
 {loading&&<p role="status">{label('Загрузка…','Loading…')}</p>}{notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error} <button type="button" onClick={()=>{setError('');setLoading(true);setReload(n=>n+1);}}>{label('Повторить','Retry')}</button></p>}
 </main>;
}
