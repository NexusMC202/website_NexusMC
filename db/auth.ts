import { env } from "cloudflare:workers";
import { derivePassword, needsPasswordRehash, passwordHashesEqual } from "./passwordKdf";

const encoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array) {
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

export async function hashPassword(password: string, saltHex?: string) {
  const pepper = process.env.PASSWORD_PEPPER
    ?? (env as unknown as { PASSWORD_PEPPER?: string }).PASSWORD_PEPPER;
  if (!pepper) throw new Error("PASSWORD_PEPPER is not configured");
  return derivePassword(password, pepper, saltHex);
}

export async function verifyAndUpgradePassword(password: string, user: Record<string, string>, verified?: {hash:string;salt:string}) {
  const current = await hashPassword(password, user.password_salt);
  if (!passwordHashesEqual(current.hash, user.password_hash)) return false;
  if (needsPasswordRehash(user.password_salt)) {
    const next = await hashPassword(password);
    const changed = await env.DB.prepare("UPDATE users SET password_hash=?,password_salt=? WHERE id=? AND password_hash=? AND password_salt=? RETURNING id")
      .bind(next.hash, next.salt, user.id, user.password_hash, user.password_salt).first<{ id: string }>();
    // A concurrent password reset/rehash must not be overwritten or bypassed.
    if (!changed) return false;
    // Session issuance must compare against the exact verifier that succeeded.
    if(verified){verified.hash=next.hash;verified.salt=next.salt;}
  }
  return true;
}

export async function ensureAuthTables() {
  const db = env.DB;
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS personal_tags (user_id TEXT PRIMARY KEY REFERENCES users(id),style_json TEXT NOT NULL,updated_at INTEGER NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, minecraft_nick TEXT NOT NULL, password_hash TEXT NOT NULL, password_salt TEXT NOT NULL, created_at INTEGER NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, remaining_entries INTEGER NOT NULL DEFAULT 2, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL)"),
    db.prepare("CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id)"),
    db.prepare("CREATE INDEX IF NOT EXISTS users_minecraft_nick_idx ON users(minecraft_nick COLLATE NOCASE)"),
    db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS users_minecraft_nick_unique_idx ON users(minecraft_nick COLLATE NOCASE) WHERE minecraft_nick <> ''"),
    db.prepare("CREATE TABLE IF NOT EXISTS email_verification_codes (id TEXT PRIMARY KEY, email TEXT NOT NULL, code_hash TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL)"),
    db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS email_verification_codes_email_idx ON email_verification_codes(email COLLATE NOCASE)"),
    db.prepare("CREATE INDEX IF NOT EXISTS email_verification_codes_expiry_idx ON email_verification_codes(expires_at)"),
    db.prepare("CREATE TABLE IF NOT EXISTS password_reset_codes (id TEXT PRIMARY KEY, email TEXT NOT NULL, code_hash TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL)"),
    db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS password_reset_codes_email_idx ON password_reset_codes(email COLLATE NOCASE)"),
    db.prepare("CREATE INDEX IF NOT EXISTS password_reset_codes_expiry_idx ON password_reset_codes(expires_at)"),
    db.prepare("CREATE TABLE IF NOT EXISTS launcher_sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL, last_used_at INTEGER NOT NULL)"),
    db.prepare("CREATE INDEX IF NOT EXISTS launcher_sessions_user_idx ON launcher_sessions(user_id)"),
    db.prepare("CREATE INDEX IF NOT EXISTS launcher_sessions_expiry_idx ON launcher_sessions(expires_at)"),
    db.prepare("CREATE TABLE IF NOT EXISTS game_login_tickets (ticket_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, minecraft_nick TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_game_login_tickets_expiry ON game_login_tickets(expires_at)"),
    db.prepare("CREATE TABLE IF NOT EXISTS user_activity (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, detail TEXT NOT NULL, source TEXT NOT NULL, created_at INTEGER NOT NULL)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_user_activity_user_created ON user_activity(user_id, created_at DESC)"),
    db.prepare("CREATE TABLE IF NOT EXISTS donations (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, amount_minor INTEGER NOT NULL, currency TEXT NOT NULL DEFAULT 'RUB', status TEXT NOT NULL DEFAULT 'paid', created_at INTEGER NOT NULL)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_donations_user_created ON donations(user_id, created_at DESC)"),
    db.prepare("CREATE TABLE IF NOT EXISTS account_device_links (device_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, source TEXT NOT NULL, created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_account_device_links_user ON account_device_links(user_id)"),
    db.prepare("CREATE TABLE IF NOT EXISTS account_security_events (id TEXT PRIMARY KEY, device_hash TEXT, ip_hash TEXT, event TEXT NOT NULL, created_at INTEGER NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS launcher_build_access (build_id TEXT PRIMARY KEY, mode TEXT NOT NULL DEFAULT 'OPEN', message TEXT NOT NULL DEFAULT '', updated_by TEXT, updated_at INTEGER NOT NULL)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_account_security_events_ip_time ON account_security_events(ip_hash, created_at)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_account_security_events_device_time ON account_security_events(device_hash, created_at)"),
  ]);
  const columns = await db.prepare("PRAGMA table_info(users)").all<{ name: string }>();
  if (!columns.results.some(column => column.name === "skin_key")) {
    await db.prepare("ALTER TABLE users ADD COLUMN skin_key TEXT").run();
  }
  if (!columns.results.some(column => column.name === "skin_model")) {
    await db.prepare("ALTER TABLE users ADD COLUMN skin_model TEXT NOT NULL DEFAULT 'default'").run();
  }
  if (!columns.results.some(column => column.name === "active_name_color")) {
    await db.prepare("ALTER TABLE users ADD COLUMN active_name_color TEXT NOT NULL DEFAULT '#FFFFFF'").run();
  }
  if (!columns.results.some(column => column.name === "name_style_mode")) await db.prepare("ALTER TABLE users ADD COLUMN name_style_mode TEXT NOT NULL DEFAULT 'DEFAULT'").run();
  if (!columns.results.some(column => column.name === "name_style_secondary")) await db.prepare("ALTER TABLE users ADD COLUMN name_style_secondary TEXT").run();
  if (!columns.results.some(column => column.name === "name_glyph")) await db.prepare("ALTER TABLE users ADD COLUMN name_glyph TEXT NOT NULL DEFAULT 'DEFAULT'").run();
  if (!columns.results.some(column => column.name === "minecraft_uuid")) await db.prepare("ALTER TABLE users ADD COLUMN minecraft_uuid TEXT").run();
  if (!columns.results.some(column => column.name === "name_gradient_json")) await db.prepare("ALTER TABLE users ADD COLUMN name_gradient_json TEXT").run();
  if (!columns.results.some(column => column.name === "name_rainbow_json")) await db.prepare("ALTER TABLE users ADD COLUMN name_rainbow_json TEXT").run();
  if (!columns.results.some(column => column.name === "active_tag")) await db.prepare("ALTER TABLE users ADD COLUMN active_tag TEXT").run();
  if (!columns.results.some(column => column.name === "is_admin")) await db.prepare("ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0").run();
  if (!columns.results.some(column => column.name === "is_technical_admin")) await db.prepare("ALTER TABLE users ADD COLUMN is_technical_admin INTEGER NOT NULL DEFAULT 0").run();
  if (!columns.results.some(column => column.name === "active_background")) await db.prepare("ALTER TABLE users ADD COLUMN active_background TEXT").run();
  if (!columns.results.some(column => column.name === "active_frame")) await db.prepare("ALTER TABLE users ADD COLUMN active_frame TEXT").run();
  const verificationColumns = await db.prepare("PRAGMA table_info(email_verification_codes)").all<{ name: string }>();
  if (!verificationColumns.results.some(column => column.name === "device_hash")) await db.prepare("ALTER TABLE email_verification_codes ADD COLUMN device_hash TEXT").run();
  if (!verificationColumns.results.some(column => column.name === "ip_hash")) await db.prepare("ALTER TABLE email_verification_codes ADD COLUMN ip_hash TEXT").run();
}

async function privateSignalHash(kind: string, value: string) {
  const secret = process.env.PASSWORD_PEPPER
    ?? (env as unknown as { PASSWORD_PEPPER?: string }).PASSWORD_PEPPER;
  if (!secret) throw new Error("PASSWORD_PEPPER is not configured");
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(`${kind}:${value}`));
  return bytesToHex(new Uint8Array(signature));
}

export async function accountSecuritySignals(request: Request, rawDeviceId: string | null | undefined) {
  const deviceId = String(rawDeviceId ?? "").trim();
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(deviceId)) throw new Error("DEVICE_ID_REQUIRED");
  const forwarded = request.headers.get("cf-connecting-ip")
    ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    ?? "unknown";
  return {
    deviceHash: await privateSignalHash("device", deviceId),
    ipHash: await privateSignalHash("ip", forwarded),
  };
}

export async function checkRegistrationProtection(deviceHash: string, ipHash: string) {
  const linked = await env.DB.prepare("SELECT user_id FROM account_device_links WHERE device_hash=? LIMIT 1")
    .bind(deviceHash).first<{ user_id: string }>();
  if (linked) return "На этом устройстве уже зарегистрирован аккаунт NEXUS. Используйте вход или восстановление пароля.";
  const hourAgo = Date.now() - 3_600_000;
  const deviceRequests = await env.DB.prepare("SELECT count(*) AS total FROM account_security_events WHERE device_hash=? AND event='CODE_REQUEST' AND created_at>=?")
    .bind(deviceHash, hourAgo).first<{ total: number }>();
  const ipRequests = await env.DB.prepare("SELECT count(*) AS total FROM account_security_events WHERE ip_hash=? AND event='CODE_REQUEST' AND created_at>=?")
    .bind(ipHash, hourAgo).first<{ total: number }>();
  if (Number(deviceRequests?.total ?? 0) >= 3 || Number(ipRequests?.total ?? 0) >= 10) {
    return "Слишком много регистраций. Подождите час или обратитесь к администрации NEXUS.";
  }
  return null;
}

export async function recordAccountSecurityEvent(deviceHash: string | null, ipHash: string | null, event: string) {
  await env.DB.prepare("INSERT INTO account_security_events (id,device_hash,ip_hash,event,created_at) VALUES (?,?,?,?,?)")
    .bind(crypto.randomUUID(), deviceHash, ipHash, event.slice(0, 32), Date.now()).run();
}

/** One launcher installation may authenticate only one NEXUS account. */
export async function bindAccountDevice(userId: string, deviceHash: string, source: string) {
  // Atomic claim: a concurrent login cannot succeed for a different owner.
  const linked = await env.DB.prepare("INSERT INTO account_device_links (device_hash,user_id,source,created_at,last_seen_at) VALUES (?,?,?,?,?) ON CONFLICT(device_hash) DO UPDATE SET last_seen_at=excluded.last_seen_at WHERE account_device_links.user_id=excluded.user_id RETURNING user_id")
    .bind(deviceHash, userId, source.slice(0, 24), Date.now(), Date.now()).first<{ user_id: string }>();
  return linked?.user_id === userId;
}

export async function recordUserActivity(userId: string, kind: string, detail: string, source: string) {
  await env.DB.prepare(
    "INSERT INTO user_activity (id,user_id,kind,detail,source,created_at) VALUES (?,?,?,?,?,?)",
  ).bind(crypto.randomUUID(), userId, kind.slice(0, 32), detail.slice(0, 240), source.slice(0, 32), Date.now()).run();
}

export async function hashLauncherToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  return bytesToHex(new Uint8Array(digest));
}

export function readBearerToken(request: Request) {
  const value = request.headers.get("authorization") ?? "";
  return value.startsWith("Bearer ") ? value.slice(7).trim() : null;
}

export async function authenticatedLauncherUser(request: Request) {
  const token = readBearerToken(request);
  if (!token) return null;
  const tokenHash = await hashLauncherToken(token);
  const row = await env.DB.prepare(
    "SELECT launcher_sessions.expires_at AS session_expires_at,launcher_sessions.token_hash,users.id,users.email,users.minecraft_nick,users.skin_key,users.skin_model,users.is_admin,users.is_technical_admin,users.username,users.display_name,users.avatar,users.tester,users.status FROM launcher_sessions JOIN users ON users.id=launcher_sessions.user_id WHERE launcher_sessions.token_hash=? AND launcher_sessions.expires_at>? AND users.status='active'"
  ).bind(tokenHash, Date.now()).first<Record<string, string>>();
  if (!row || ((env as unknown as { NEXUS_TESTER_ONLY?: string }).NEXUS_TESTER_ONLY === "true" && Number(row.tester) !== 1)) return null;
  await env.DB.prepare("UPDATE launcher_sessions SET last_used_at=? WHERE token_hash=?")
    .bind(Date.now(), tokenHash).run();
  return row;
}

export async function hashVerificationCode(challengeId: string, code: string) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(`${challengeId}:${code}`));
  return bytesToHex(new Uint8Array(digest));
}

export async function authenticatedUser(request: Request) {
  const sessionId = readSessionId(request);
  if (!sessionId) return null;
  return env.DB.prepare(
    "SELECT sessions.expires_at AS session_expires_at,users.id,users.email,users.minecraft_nick,users.minecraft_uuid,users.skin_key,users.skin_model,users.active_name_color,users.name_style_mode,users.name_style_secondary,users.name_gradient_json,users.name_rainbow_json,users.name_glyph,users.active_tag,users.active_background,users.active_frame,users.is_admin FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.id=? AND sessions.expires_at>? AND sessions.remaining_entries>0 AND users.status='active'"
  ).bind(sessionId, Date.now()).first<Record<string, string>>();
}

export function validateMinecraftSkin(file: File) {
  if (file.type !== "image/png" || file.size < 24 || file.size > 2 * 1024 * 1024) return false;
  return true;
}

export function sessionCookie(id: string, maxAge = 60 * 60 * 24 * 30) {
  return `nexus_session=${id}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

export function readSessionId(request: Request) {
  return request.headers.get("cookie")?.match(/(?:^|;\s*)nexus_session=([^;]+)/)?.[1] ?? null;
}


export function accountResponse(value: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Cache-Control", "no-store");
  return Response.json(value, { ...init, headers });
}
