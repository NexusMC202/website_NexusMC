import { env } from "cloudflare:workers";
import { authenticatedLauncherUser, ensureAuthTables, hashLauncherToken } from "../../../../db/auth";

export async function POST(request: Request) {
 try {
  const gate = await guardAuthRequest(request, "token");
  if (gate instanceof Response) return gate;
  request = gate;
  await ensureAuthTables();
  const user = await authenticatedLauncherUser(request);
  if (!user) return Response.json({ error: "AUTH_REQUIRED" }, { status: 401 });

  if(!user.minecraft_nick)return Response.json({error:"Завершите настройку Minecraft-ника на сайте NEXUS.",code:"PROFILE_INCOMPLETE",setupUrl:"/profile/setup"},{status:409});
  const ticketBytes = crypto.getRandomValues(new Uint8Array(32));
  const ticket = Array.from(ticketBytes, byte => byte.toString(16).padStart(2, "0")).join("");
  const ticketHash = await hashLauncherToken(ticket);
  const now = Date.now();
  // Single login exchange, bound to this precise issuer. Reconnects require a
  // new exchange; a reusable game session needs a separately verified contract.
  const expiresAt = now + 2 * 60 * 1000;
  const fence="EXISTS(SELECT 1 FROM launcher_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.user_id=? AND s.expires_at>? AND u.status='active' AND u.minecraft_nick=?)";
  const results=await env.DB.batch([
    env.DB.prepare("DELETE FROM game_login_tickets WHERE (expires_at<=? OR user_id=?) AND "+fence+"").bind(now,user.id,user.token_hash,user.id,now,user.minecraft_nick),
    env.DB.prepare("INSERT INTO game_login_tickets (ticket_hash,user_id,minecraft_nick,expires_at,created_at) SELECT ?,?,?,?,? WHERE "+fence+" RETURNING ticket_hash")
      .bind(ticketHash,user.id,user.minecraft_nick,expiresAt,now,user.token_hash,user.id,now,user.minecraft_nick),
    env.DB.prepare("INSERT INTO game_ticket_contexts(ticket_hash,issuer_session_hash,audience,operation,version) SELECT ticket_hash,?,'nexus-minecraft','game-login',1 FROM game_login_tickets WHERE ticket_hash=? AND "+fence)
      .bind(user.token_hash,ticketHash,user.token_hash,user.id,now,user.minecraft_nick),
  ]);
  if(results[1].results.length!==1)return Response.json({error:"AUTH_REVOKED"},{status:401,headers:{"Cache-Control":"no-store"}});
  return Response.json({ ticket, minecraftNick: user.minecraft_nick, expiresAt, audience:"nexus-minecraft", operation:"game-login", version:1 }, {
    headers: { "Cache-Control": "no-store" },
  });
 } catch { return Response.json({error:"GAME_TICKET_UNAVAILABLE"},{status:503,headers:{"Cache-Control":"no-store"}}); }
}
import { guardAuthRequest } from "../../../../db/authRateLimit";
