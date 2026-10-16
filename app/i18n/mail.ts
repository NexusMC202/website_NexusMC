import {dictionary} from './dictionary';
import {makeTranslator,type Locale} from './core';
export {localeFromCookie} from './core';
export function verificationEmailCopy(code:string,locale:Locale='ru',purpose:'register'|'reset'='register'){
 if(!/^[0-9]{6}$/.test(code))throw new Error('Invalid verification code');
 const t=makeTranslator(dictionary,locale);
 const copy=purpose==='register'?{subject:t('{code} — код регистрации NEXUS',{code}),text:t('Код регистрации NEXUS: {code}. Действует 10 минут. Никому его не сообщайте.',{code})}:{subject:t('{code} — восстановление аккаунта NEXUS',{code}),text:`${code} — ${t('Код для восстановления пароля действует 10 минут. Никому его не сообщайте.')}`};
 const en=locale==='en',reset=purpose==='reset';
 const title=en?(reset?'Reset your password':'Confirm your email'):(reset?'Восстановите пароль':'Подтвердите почту');
 const intro=en?(reset?'Enter this code in the password recovery form.':'Enter this code in NEXUS to finish creating your account.'):(reset?'Введите этот код в форме восстановления пароля.':'Введите этот код в NEXUS, чтобы завершить создание аккаунта.');
 const label=en?'YOUR VERIFICATION CODE':'КОД ПОДТВЕРЖДЕНИЯ';
 const expiry=en?'Valid for 10 minutes':'Действует 10 минут';
 const warning=en?'Keep this code private. NEXUS staff will never ask you for it.':'Никому не сообщайте код. Сотрудники NEXUS не будут его запрашивать.';
 const ignore=en?'If you did not request this email, you can ignore it.':'Если вы не запрашивали это письмо, просто проигнорируйте его.';
 // Self-contained email adapter of the Launcher graphite/blue token palette.
 const html=`<!doctype html><html lang="${en?'en':'ru'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#0a0e14;color:#f1f4f8;font-family:Segoe UI,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;">${title}. ${expiry}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0a0e14;"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
<tr><td style="padding:0 8px 24px;"><span style="color:#a6c9ff;font-size:24px;font-weight:800;letter-spacing:3px;">NEXUS</span><br><span style="color:#a5b1c2;font-size:11px;line-height:24px;">ForceCore Production</span></td></tr>
<tr><td style="background:#10161f;border:1px solid #2b3747;border-radius:16px;padding:32px 24px;">
<h1 style="margin:0 0 16px;font-size:28px;line-height:1.25;font-weight:700;">${title}</h1>
<p style="margin:0 0 28px;color:#a5b1c2;font-size:15px;line-height:1.6;">${intro}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="background:#18212c;border:1px solid #2b3747;border-radius:12px;padding:22px 8px;">
<div style="color:#a5b1c2;font-size:10px;font-weight:700;letter-spacing:1px;">${label}</div>
<div style="margin:14px 0;color:#a6c9ff;font-family:Consolas,monospace;font-size:38px;line-height:1.2;font-weight:700;letter-spacing:5px;">${code}</div>
<div style="color:#a5b1c2;font-size:12px;">${expiry}</div></td></tr></table>
<p style="margin:24px 0 0;color:#f1f4f8;font-size:13px;line-height:1.6;">${warning}</p>
</td></tr><tr><td style="padding:22px 8px;color:#a5b1c2;font-size:12px;line-height:1.6;">${ignore}<br><span style="line-height:28px;">NEXUS / ForceCore Production</span></td></tr>
</table></td></tr></table></body></html>`;
 return {...copy,html};
}
