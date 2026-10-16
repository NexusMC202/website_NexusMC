import { guardAuthRequest } from "../../../../../db/authRateLimit";
import {localeFromCookie,verificationMailer,resolveMailConfiguration,type MailConfiguration} from '../../../../../db/verificationMailer';
import {env} from 'cloudflare:workers';
import { accountResponse,ensureAuthTables,hashVerificationCode} from '../../../../../db/auth';

export async function POST(request:Request){
 const gate=await guardAuthRequest(request,'code');if(gate instanceof Response)return gate;request=gate;
 await ensureAuthTables();
 const {email}=await request.json() as {email?:string};const cleanEmail=email?.trim().toLowerCase();
 if(!cleanEmail||cleanEmail.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))return accountResponse({error:'Введите корректную электронную почту.'},{status:400});
 // Decoy challenges preserve the same public cooldown contract for unknown accounts.
 const now=Date.now(),id=crypto.randomUUID();
 const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1_000_000).padStart(6,'0');
 const hash=await hashVerificationCode(id,code);
 const issued=await env.DB.prepare('INSERT INTO password_reset_codes(id,email,code_hash,attempts,expires_at,created_at) VALUES(?,?,?,0,?,?) ON CONFLICT(email) DO UPDATE SET id=excluded.id,code_hash=excluded.code_hash,attempts=0,expires_at=excluded.expires_at,created_at=excluded.created_at WHERE created_at<=? RETURNING id')
  .bind(id,cleanEmail,hash,now+600000,now,now-60000).first<{id:string}>();
 const current=issued??await env.DB.prepare('SELECT id FROM password_reset_codes WHERE email=?').bind(cleanEmail).first<{id:string}>();
 if(issued){
  const user=await env.DB.prepare('SELECT id FROM users WHERE lower(email)=? LIMIT 1').bind(cleanEmail).first();
  if(user)try{
   const bindings=env as unknown as MailConfiguration;
   const send=verificationMailer(resolveMailConfiguration(bindings,{EMAIL_DELIVERY:process.env.EMAIL_DELIVERY,NEXUS_ENVIRONMENT:process.env.NEXUS_ENVIRONMENT,RESEND_API_KEY:process.env.RESEND_API_KEY,EMAIL_FROM:process.env.EMAIL_FROM}));
   await send({email:cleanEmail,code,locale:localeFromCookie(request.headers.get('cookie')),purpose:'reset'});
  }catch{
   await env.DB.prepare("UPDATE password_reset_codes SET code_hash='UNDELIVERED' WHERE id=?").bind(id).run();
   console.error(JSON.stringify({event:'password_reset_delivery_unavailable'}));
  }
 }
 return accountResponse({ok:true,challengeId:current?.id??id,email:cleanEmail},{headers:{'Cache-Control':'no-store'}});
}


