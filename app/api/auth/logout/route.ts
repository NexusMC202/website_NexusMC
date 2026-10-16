import { env } from "cloudflare:workers";
import { accountResponse, ensureAuthTables, readSessionId, sessionCookie } from "../../../../db/auth";

export async function POST(request: Request) {
  const gate = await guardAuthRequest(request, "token");
  if (gate instanceof Response) return gate;
  request = gate;
  await ensureAuthTables();
  const id = readSessionId(request);
  if (id) await env.DB.prepare("DELETE FROM sessions WHERE id=?").bind(id).run();
  return accountResponse(
    { ok: true },
    { headers: { "Set-Cookie": sessionCookie("", 0) } },
  );
}
import { guardAuthRequest } from "../../../../db/authRateLimit";

