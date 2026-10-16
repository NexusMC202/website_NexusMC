import { env } from "cloudflare:workers";
import { accountSecuritySignals, bindAccountDevice, accountResponse, ensureAuthTables, hashLauncherToken, verifyAndUpgradePassword, recordAccountSecurityEvent, recordUserActivity } from "../../../../../db/auth";
import { allowMinecraftNick, offlineMinecraftUuid } from "../../../../../db/minecraftServer";

export async function POST(request: Request) {
  const gate = await guardAuthRequest(request, "login");
  if (gate instanceof Response) return gate;
  request = gate;
  await ensureAuthTables();
  const { identifier, password, deviceId } = await request.json() as Record<string, string>;
  const cleanIdentifier = (identifier ?? "").trim().toLowerCase();
  if (!cleanIdentifier || !password) {
    return accountResponse({ error: "Укажите ник или почту и пароль." }, { status: 400 });
  }
  const user = await env.DB.prepare(
    "SELECT id,email,minecraft_nick,password_hash,password_salt,skin_key,skin_model,is_admin,username,display_name,avatar,tester,status FROM users WHERE lower(email)=? OR lower(minecraft_nick)=? LIMIT 1",
  ).bind(cleanIdentifier, cleanIdentifier).first<Record<string, string>>();
  if (!user) return accountResponse({ error: "Неверный ник, почта или пароль." }, { status: 401 });
  if (user.status !== "active") return accountResponse({ error: "Аккаунт недоступен. Обратитесь в поддержку NEXUS." }, { status: 403 });
  const verified={hash:user.password_hash,salt:user.password_salt};
  try {
    if (!await verifyAndUpgradePassword(password, user, verified)) {
      return accountResponse({ error: "Неверный ник, почта или пароль." }, { status: 401 });
    }
  } catch {
    return accountResponse({error:"Сервис входа занят. Повторите позже."}, {status:503,headers:{"Retry-After":"5","Cache-Control":"no-store"}});
  }
  if ((env as unknown as { NEXUS_TESTER_ONLY?: string }).NEXUS_TESTER_ONLY === "true" && Number(user.tester) !== 1) {
    return accountResponse({ error: "Доступ к тестовой версии ещё не открыт." }, { status: 403 });
  }
  let signals;
  try {
    signals = await accountSecuritySignals(request, deviceId);
  } catch {
    return accountResponse({ error: "Обновите NEXUS Launcher: вход без идентификатора устройства запрещён." }, { status: 426 });
  }
  if (!await bindAccountDevice(user.id, signals.deviceHash, "launcher")) {
    await recordAccountSecurityEvent(signals.deviceHash, signals.ipHash, "MULTI_ACCOUNT_BLOCK");
    return accountResponse({ error: "На этой установке NEXUS Launcher уже привязан другой аккаунт. Мультиаккаунты запрещены." }, { status: 403 });
  }
  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = Array.from(tokenBytes, byte => byte.toString(16).padStart(2, "0")).join("");
  const tokenHash = await hashLauncherToken(token);
  const now = Date.now();
  const issued=await env.DB.batch([
    env.DB.prepare("DELETE FROM launcher_sessions WHERE expires_at<=?").bind(now),
    env.DB.prepare("INSERT INTO launcher_sessions (token_hash,user_id,expires_at,created_at,last_used_at) SELECT ?,?,?,?,? FROM users WHERE id=? AND status='active' AND password_hash=? AND password_salt=? RETURNING token_hash")
      .bind(tokenHash, user.id, now + 2592000000, now, now,user.id,verified.hash,verified.salt),
  ]);
  if(issued[1].results.length!==1)return accountResponse({error:"AUTH_REVOKED"},{status:403});
  if (user.minecraft_nick) try {
    await env.DB.prepare("UPDATE users SET minecraft_uuid=? WHERE id=?").bind(offlineMinecraftUuid(user.minecraft_nick),user.id).run();
    await allowMinecraftNick(user.minecraft_nick);
  } catch {
    console.error(JSON.stringify({ event: "minecraft_whitelist_resync_failed", minecraftNick: user.minecraft_nick,
      error: "SERVER_SYNC_FAILED" }));
  }
  await recordUserActivity(user.id, "login", "Вход через NEXUS Launcher", "launcher");
  return accountResponse({
    token,
    expiresAt: now + 2592000000,
    user: {
      id: user.id,
      profileCompleted: Boolean(user.minecraft_nick),
      username: user.username,
      displayName: user.display_name,
      avatar: user.avatar,
      tester: Number(user.tester) === 1,
      email: user.email,
      minecraftNick: user.minecraft_nick,
      minecraftUuid: user.minecraft_nick ? offlineMinecraftUuid(user.minecraft_nick) : null,
      skinUrl: user.skin_key ? "/api/launcher/profile/skin" : null,
      skinModel: user.skin_model ?? "default",
      isAdmin: Number(user.is_admin ?? 0) === 1,
    },
  });
}
import { guardAuthRequest } from "../../../../../db/authRateLimit";
