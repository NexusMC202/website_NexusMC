import { env } from "cloudflare:workers";
import { ensureAuthTables, hashLauncherToken, readBearerToken } from "../../../../../db/auth";

export async function POST(request: Request) {
  const gate = await guardAuthRequest(request, "token");
  if (gate instanceof Response) return gate;
  request = gate;
  await ensureAuthTables();
  const token = readBearerToken(request);
  if (token) {
    const tokenHash = await hashLauncherToken(token);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM game_login_tickets WHERE user_id IN (SELECT user_id FROM launcher_sessions WHERE token_hash=?)").bind(tokenHash),
      env.DB.prepare("DELETE FROM launcher_sessions WHERE token_hash=?").bind(tokenHash),
    ]);
  }
  return Response.json({ ok: true });
}
import { guardAuthRequest } from "../../../../../db/authRateLimit";
