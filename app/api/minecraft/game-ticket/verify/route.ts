import { env } from "cloudflare:workers";
import { authenticatedLauncherUser, ensureAuthTables, hashLauncherToken } from "../../../../../db/auth";
import { guardAuthRequest } from "../../../../../db/authRateLimit";

export async function POST(request: Request) {
 try {
  const gate = await guardAuthRequest(request, "token");
  if (gate instanceof Response) return gate;
  request = gate;
  await ensureAuthTables();
  const issuer = await authenticatedLauncherUser(request);
  if (!issuer) return Response.json({valid:false}, {status:401,headers:{"Cache-Control":"no-store"}});
  const body = await request.json().catch(() => null) as { ticket?: string; minecraftNick?: string; audience?:string; operation?:string; version?:number } | null;
  const ticket = String(body?.ticket ?? "");
  const minecraftNick = String(body?.minecraftNick ?? "").trim();
  if (!body || Object.keys(body).some(k=>!['ticket','minecraftNick','audience','operation','version'].includes(k)) || body.audience!=='nexus-minecraft' || body.operation!=='game-login' || body.version!==1 || !/^[a-f0-9]{64}$/.test(ticket) || !/^[A-Za-z0-9_]{3,16}$/.test(minecraftNick)) {
    return Response.json({ valid: false }, { status: 400 });
  }

  const ticketHash = await hashLauncherToken(ticket);
  const now = Date.now();
  const session = await env.DB.prepare(
    "UPDATE game_ticket_contexts SET consumed_at=? WHERE ticket_hash=? AND consumed_at IS NULL AND version=1 AND audience='nexus-minecraft' AND operation='game-login' AND issuer_session_hash=? " +
    "AND EXISTS(SELECT 1 FROM game_login_tickets t JOIN users u ON u.id=t.user_id JOIN launcher_sessions s ON s.user_id=t.user_id AND s.token_hash=game_ticket_contexts.issuer_session_hash " +
    "WHERE t.ticket_hash=game_ticket_contexts.ticket_hash AND t.user_id=? AND u.status='active' AND t.expires_at>? AND s.expires_at>? AND t.minecraft_nick=? AND u.minecraft_nick=t.minecraft_nick) RETURNING ticket_hash",
  ).bind(now,ticketHash,issuer.token_hash,issuer.id,now,now,minecraftNick).first();
  if (!session) return Response.json({ valid: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  return Response.json({ valid: true, minecraftNick }, {
    headers: { "Cache-Control": "no-store" },
  });
 } catch { return Response.json({error:"GAME_TICKET_UNAVAILABLE"},{status:503,headers:{"Cache-Control":"no-store"}}); }
}
