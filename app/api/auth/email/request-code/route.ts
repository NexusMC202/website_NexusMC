import {accountCredentials, registrationPayload} from "../../../../../db/accountPolicy";
import { localeFromCookie, verificationMailer, resolveMailConfiguration, type MailConfiguration } from "../../../../../db/verificationMailer";
import { env } from "cloudflare:workers";
import { accountSecuritySignals, checkRegistrationProtection, accountResponse, ensureAuthTables, hashVerificationCode, recordAccountSecurityEvent } from "../../../../../db/auth";

export async function POST(request: Request) {
  const gate = await guardAuthRequest(request, "code");
  if (gate instanceof Response) return gate;
  request = gate;
  let payload;
  try { payload = registrationPayload(await request.json()); }
  catch { return accountResponse({error:"Некорректные поля запроса."},{status:400}); }
  const { email, deviceId, password } = payload;
  try {accountCredentials(email??"",password??"")}catch(error){return accountResponse({error:error instanceof Error?error.message:"Некорректные данные."},{status:400})}
  const cleanEmail = email?.trim().toLowerCase();
  if (!cleanEmail || cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return accountResponse({ error: "Введите корректную электронную почту." }, { status: 400 });
  }
  await ensureAuthTables();
  let signals;
  try { signals = await accountSecuritySignals(request, deviceId); }
  catch { return accountResponse({ error: "Не удалось подтвердить устройство. Обновите страницу." }, { status: 400 }); }
  const protectionError = await checkRegistrationProtection(signals.deviceHash, signals.ipHash);
  if (protectionError) return accountResponse({ error: protectionError }, { status: 429 });
  const exists = await env.DB.prepare("SELECT id FROM users WHERE lower(email)=? LIMIT 1").bind(cleanEmail).first();
  if (exists) return accountResponse({ error: "Аккаунт с такой почтой уже существует." }, { status: 409 });
  const recent = await env.DB.prepare("SELECT created_at FROM email_verification_codes WHERE lower(email)=? LIMIT 1")
    .bind(cleanEmail).first<{ created_at: number }>();
  if (recent && Date.now() - Number(recent.created_at) < 60_000) {
    return accountResponse({ error: "Новый код можно запросить через минуту." }, { status: 429 });
  }
  let send;
  try {
    const bindings = env as unknown as MailConfiguration;
    send = verificationMailer(resolveMailConfiguration(bindings,{
      EMAIL_DELIVERY: process.env.EMAIL_DELIVERY,
      NEXUS_ENVIRONMENT: process.env.NEXUS_ENVIRONMENT,
      RESEND_API_KEY: process.env.RESEND_API_KEY,
      EMAIL_FROM: process.env.EMAIL_FROM,
    }));
  } catch { return accountResponse({ error: "Отправка писем ещё не подключена администратором." }, { status: 503 }); }
  const challengeId = crypto.randomUUID();
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
  const codeHash = await hashVerificationCode(challengeId, code);
  await env.DB.prepare("DELETE FROM email_verification_codes WHERE lower(email)=?").bind(cleanEmail).run();
  await env.DB.prepare("INSERT INTO email_verification_codes (id,email,code_hash,attempts,expires_at,created_at,device_hash,ip_hash) VALUES (?,?,?,?,?,?,?,?)")
    .bind(challengeId, cleanEmail, codeHash, 0, Date.now() + 600_000, Date.now(), signals.deviceHash, signals.ipHash).run();
  await recordAccountSecurityEvent(signals.deviceHash, signals.ipHash, "CODE_REQUEST");
  try { await send({ email: cleanEmail, code, locale:localeFromCookie(request.headers.get("cookie")) }); }
  catch {
    await env.DB.prepare("DELETE FROM email_verification_codes WHERE id=?").bind(challengeId).run();
    return accountResponse({ error: "Не удалось отправить письмо. Попробуйте позже." }, { status: 502 });
  }
  return accountResponse({ ok: true, challengeId, email: cleanEmail });
}
import { guardAuthRequest } from "../../../../../db/authRateLimit";

