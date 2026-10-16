import { env } from "cloudflare:workers";
import { accountResponse, ensureAuthTables, verifyAndUpgradePassword, recordUserActivity, sessionCookie } from "../../../../db/auth";

export async function POST(request: Request) {
  const gate = await guardAuthRequest(request, "login");
  if (gate instanceof Response) return gate;
  request = gate;
  await ensureAuthTables();
  const { identifier, email, password } = await request.json() as Record<string,string>;
  const cleanIdentifier = (identifier || email || "").trim().toLowerCase();
  if (!cleanIdentifier || !password) return accountResponse({ error: "Укажите ник или почту и пароль." }, { status: 400 });
  const user = await env.DB.prepare(
    "SELECT id,email,minecraft_nick,password_hash,password_salt,status FROM users WHERE lower(email) = ? OR lower(minecraft_nick) = ? LIMIT 1"
  ).bind(cleanIdentifier, cleanIdentifier).first<Record<string,string>>();
  if (!user) return accountResponse({ error: "Неверный ник, почта или пароль." }, { status: 401 });
  const verified={hash:user.password_hash,salt:user.password_salt};
  try {
    if (!await verifyAndUpgradePassword(password, user, verified)) return accountResponse({ error: "Неверный ник, почта или пароль." }, { status: 401 });
  } catch {
    return accountResponse({error:"Сервис входа занят. Повторите позже."}, {status:503,headers:{"Retry-After":"5","Cache-Control":"no-store"}});
  }
  if (user.status !== "active") return accountResponse({ error: "Аккаунт недоступен." }, { status: 403 });
  const session = crypto.randomUUID();
  const saved=await env.DB.prepare("INSERT INTO sessions (id,user_id,remaining_entries,expires_at,created_at) SELECT ?,?,?,?,? FROM users WHERE id=? AND status='active' AND password_hash=? AND password_salt=? RETURNING id")
    .bind(session, user.id, 2, Date.now() + 2592000000, Date.now(),user.id,verified.hash,verified.salt).first();
  if(!saved)return accountResponse({error:"AUTH_REVOKED"},{status:403});
  await recordUserActivity(user.id, "login", "Вход в профиль на сайте", "website");
  return accountResponse({ ok: true, user: { email: user.email, minecraftNick: user.minecraft_nick, profileCompleted:Boolean(user.minecraft_nick) }, remainingEntries: 2 }, { headers: { "Set-Cookie": sessionCookie(session) } });
}
import { guardAuthRequest } from "../../../../db/authRateLimit";

