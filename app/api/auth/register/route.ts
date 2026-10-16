import { accountCredentials, registrationPayload } from "../../../../db/accountPolicy";
import { env } from "cloudflare:workers";
import { accountSecuritySignals, checkRegistrationProtection, accountResponse, ensureAuthTables, hashPassword, hashVerificationCode, recordAccountSecurityEvent, recordUserActivity, sessionCookie } from "../../../../db/auth";

export async function POST(request: Request) {
  const gate = await guardAuthRequest(request, "register");
  if (gate instanceof Response) return gate;
  request = gate;
  const contentType = request.headers.get("content-type") ?? "";
  let payload;
  try { payload = registrationPayload(contentType.includes("multipart/form-data") ? await request.formData() : await request.json()); }
  catch { return accountResponse({error:"Некорректные поля запроса."},{status:400}); }
  const {email = "", password = "", challengeId = "", verificationCode = "", deviceId = ""} = payload;
  let fields;
  try {
    fields = accountCredentials(email, password);
  } catch (error) {
    return accountResponse({ error: error instanceof Error ? error.message : "Некорректные данные." }, { status: 400 });
  }
  const cleanEmail = fields.email;

  if (!challengeId || !/^\d{6}$/.test(verificationCode)) {
    return accountResponse({ error: "Введите шестизначный код из письма." }, { status: 400 });
  }
  await ensureAuthTables();
  let signals;
  try { signals = await accountSecuritySignals(request, deviceId); }
  catch { return accountResponse({ error: "Не удалось подтвердить устройство. Обновите страницу." }, { status: 400 }); }
  const challenge = await env.DB.prepare("UPDATE email_verification_codes SET attempts=attempts+1 WHERE id=? AND lower(email)=? AND expires_at>=? AND attempts<5 RETURNING email,code_hash,device_hash,ip_hash")
    .bind(challengeId, cleanEmail, Date.now()).first<Record<string, string | number>>();
  if (!challenge) {
    return accountResponse({ error: "Код истёк. Запросите новый код." }, { status: 400 });
  }
  if (challenge.device_hash !== signals.deviceHash || challenge.ip_hash !== signals.ipHash) {
    return accountResponse({ error: "Регистрацию нужно завершить на том же устройстве и подключении." }, { status: 403 });
  }
  const suppliedHash = await hashVerificationCode(challengeId, verificationCode);
  if (suppliedHash !== challenge.code_hash) {
    return accountResponse({ error: "Неверный код подтверждения." }, { status: 400 });
  }
  const exists = await env.DB.prepare(
    "SELECT email FROM users WHERE lower(email) = ? LIMIT 1"
  ).bind(cleanEmail).first<Record<string,string>>();
  if (exists) {
    return accountResponse({error:"Аккаунт с такой почтой уже существует."},{status:409});
  }
  const protectionError = await checkRegistrationProtection(signals.deviceHash, signals.ipHash);
  if (protectionError) return accountResponse({ error: protectionError }, { status: 409 });
  const id = crypto.randomUUID();
  try {
    const secured = await hashPassword(password);
    const session = crypto.randomUUID();
    const committed = await env.DB.batch([
      env.DB.prepare("INSERT INTO users (id,email,minecraft_nick,password_hash,password_salt,created_at,skin_key,username,display_name,updated_at) SELECT ?,?,'',?,?,?,?,NULL,NULL,? FROM email_verification_codes WHERE id=? AND code_hash=? AND expires_at>=? AND attempts<=5 AND device_hash=? AND ip_hash=? RETURNING id")
        .bind(id, cleanEmail, secured.hash, secured.salt, Date.now(), null, Date.now(), challengeId, suppliedHash, Date.now(), signals.deviceHash, signals.ipHash),
      env.DB.prepare("DELETE FROM email_verification_codes WHERE id=? AND EXISTS(SELECT 1 FROM users WHERE id=?)").bind(challengeId,id),
      env.DB.prepare("INSERT INTO sessions (id,user_id,remaining_entries,expires_at,created_at) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM users WHERE id=?)")
        .bind(session, id, 2, Date.now() + 2592000000, Date.now(),id),
      env.DB.prepare("INSERT INTO account_device_links (device_hash,user_id,source,created_at,last_seen_at) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM users WHERE id=?)")
        .bind(signals.deviceHash, id, "website", Date.now(), Date.now(),id),
    ]);
    if(!committed[0].results.length)return accountResponse({error:"Код истёк или уже использован. Запросите новый код."},{status:400});
    await recordAccountSecurityEvent(signals.deviceHash, signals.ipHash, "REGISTER_SUCCESS");
    await recordUserActivity(id, "registration", "Аккаунт NEXUS создан", "website");
    return accountResponse({ ok: true, user: { email: cleanEmail, minecraftNick: "", profileCompleted:false }, remainingEntries: 2 }, { headers: { "Set-Cookie": sessionCookie(session) } });
  } catch (registrationError) {
    if(String(registrationError).includes("UNIQUE constraint"))return accountResponse({error:"Аккаунт с такой почтой или устройства уже существует."},{status:409});
    console.error(JSON.stringify({ event: "registration_failed" }));
    return accountResponse({ error: "Не удалось завершить регистрацию. Повторите попытку через несколько секунд." }, { status: 500 });
  }
}
import { guardAuthRequest } from "../../../../db/authRateLimit";
