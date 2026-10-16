import { env } from "cloudflare:workers";
import { accountResponse, ensureAuthTables, hashPassword, hashVerificationCode } from "../../../../../db/auth";
import { guardAuthRequest } from "../../../../../db/authRateLimit";

export async function POST(request: Request) {
  const gate = await guardAuthRequest(request, "verify");
  if (gate instanceof Response) return gate;
  request = gate;
  await ensureAuthTables();
  const { email, challengeId, verificationCode, password } = await request.json() as Record<string, string | undefined>;
  const cleanEmail = email?.trim().toLowerCase();
  if (!cleanEmail || !challengeId || !/^\d{6}$/.test(verificationCode ?? "") || !password || password.length < 8) {
    return accountResponse({ error: "Введите код из письма и новый пароль минимум из 8 символов." }, { status: 400 });
  }

  const challenge = await env.DB.prepare("UPDATE password_reset_codes SET attempts=attempts+1 WHERE id=? AND lower(email)=? AND expires_at>=? AND attempts<5 RETURNING email,code_hash")
    .bind(challengeId, cleanEmail, Date.now()).first<Record<string, string | number>>();
  if (!challenge) {
    return accountResponse({ error: "Код неверен или истёк. Запросите новый." }, { status: 400 });
  }

  const suppliedHash = await hashVerificationCode(challengeId, verificationCode!);
  if (suppliedHash !== challenge.code_hash) {
    return accountResponse({ error: "Код неверен или истёк. Запросите новый." }, { status: 400 });
  }

  const user = await env.DB.prepare("SELECT id FROM users WHERE lower(email)=? LIMIT 1").bind(cleanEmail).first<{ id: string }>();
  if (!user) return accountResponse({ error: "Код неверен или истёк. Запросите новый." }, { status: 400 });
  const secured = await hashPassword(password);
  // D1 batch is transactional: only the first consumer changes the password.
  // Keep the challenge until all session types have been revoked.
  const live = "EXISTS (SELECT 1 FROM password_reset_codes WHERE id=? AND code_hash=? AND expires_at>=?)";
  const now = Date.now();
  const results = await env.DB.batch([
    env.DB.prepare(`UPDATE users SET password_hash=?,password_salt=? WHERE id=? AND ${live}`).bind(secured.hash, secured.salt, user.id, challengeId, suppliedHash, now),
    ...["sessions", "launcher_sessions", "game_login_tickets"].map(table =>
      env.DB.prepare(`DELETE FROM ${table} WHERE user_id=? AND ${live}`).bind(user.id, challengeId, suppliedHash, now)),
    env.DB.prepare("DELETE FROM password_reset_codes WHERE id=? AND code_hash=?").bind(challengeId, suppliedHash),
  ]);
  if (!results[0].meta.changes) return accountResponse({ error: "Код неверен или истёк. Запросите новый." }, { status: 400 });
  return accountResponse({ ok: true });
}

