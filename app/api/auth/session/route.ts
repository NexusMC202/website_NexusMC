import { env } from "cloudflare:workers";
import { accountResponse, ensureAuthTables, readSessionId, sessionCookie } from "../../../../db/auth";
import { canChangeNickname } from "../../../../db/nicknameAccess";

async function findSession(request: Request) {
  const id = readSessionId(request);
  if (!id) return { id: null, row: null };
  const row = await env.DB.prepare(
    "SELECT users.id AS user_id, sessions.remaining_entries, sessions.expires_at, users.email, users.minecraft_nick, users.skin_key, users.skin_model, users.active_name_color, users.name_style_mode, users.name_style_secondary, users.name_glyph, users.is_admin,users.status FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.id=?",
  ).bind(id).first<Record<string, number | string>>();
  return { id, row };
}

export async function GET(request: Request) {
  const gate = await guardAuthRequest(request, "token");
  if (gate instanceof Response) return gate;
  request = gate;
  await ensureAuthTables();
  const { id, row } = await findSession(request);
  if (!id || !row || Number(row.expires_at) < Date.now() || Number(row.remaining_entries) <= 0 || row.status !== "active") {
    return accountResponse(
      { authenticated: false },
      id ? { status: 401, headers: { "Set-Cookie": sessionCookie("", 0) } } : undefined,
    );
  }
  return accountResponse({
    authenticated: true,
    remainingEntries: Number(row.remaining_entries),
    user: { email: row.email, minecraftNick: row.minecraft_nick, profileCompleted:Boolean(row.minecraft_nick), skinUrl: row.skin_key ? "/api/profile/skin" : null, skinModel: row.skin_model ?? "default", activeNameColor: row.active_name_color ?? "#FFFFFF", nameStyleMode: row.name_style_mode ?? "DEFAULT", nameStyleSecondary: row.name_style_secondary ?? "#A855F7", nameGlyph: row.name_glyph ?? "DEFAULT", isAdmin: Number(row.is_admin) === 1, canChangeNickname: await canChangeNickname(String(row.user_id), row.is_admin) },
  });
}

export async function POST(request: Request) {
  const gate = await guardAuthRequest(request, "token");
  if (gate instanceof Response) return gate;
  request = gate;
  await ensureAuthTables();
  const { id, row } = await findSession(request);
  if (!id) return accountResponse({ authenticated: false, reason: "missing" });
  if (!row || Number(row.expires_at) < Date.now() || Number(row.remaining_entries) <= 0 || row.status !== "active") {
    await env.DB.prepare("DELETE FROM sessions WHERE id=?").bind(id).run();
    return accountResponse({ authenticated: false, reason: "expired" }, { status: 401, headers: { "Set-Cookie": sessionCookie("", 0) } });
  }
  const changed=await env.DB.prepare("UPDATE sessions SET remaining_entries=remaining_entries-1 WHERE id=? AND remaining_entries>0 AND expires_at>? AND EXISTS(SELECT 1 FROM users WHERE users.id=sessions.user_id AND users.status='active') RETURNING remaining_entries").bind(id,Date.now()).first<{remaining_entries:number}>();
  if(!changed)return accountResponse({authenticated:false,reason:'revoked'},{status:401,headers:{'Cache-Control':'no-store','Set-Cookie':sessionCookie('',0)}});
  const remaining = changed.remaining_entries;
  return accountResponse({ authenticated: true, remainingEntries: remaining, user: { email: row.email, minecraftNick: row.minecraft_nick, profileCompleted:Boolean(row.minecraft_nick), skinUrl: row.skin_key ? "/api/profile/skin" : null, skinModel: row.skin_model ?? "default", activeNameColor: row.active_name_color ?? "#FFFFFF", nameStyleMode: row.name_style_mode ?? "DEFAULT", nameStyleSecondary: row.name_style_secondary ?? "#A855F7", nameGlyph: row.name_glyph ?? "DEFAULT", isAdmin: Number(row.is_admin) === 1, canChangeNickname: await canChangeNickname(String(row.user_id), row.is_admin) } });
}
import { guardAuthRequest } from "../../../../db/authRateLimit";

