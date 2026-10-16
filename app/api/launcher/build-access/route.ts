import { authenticatedLauncherUser, ensureAuthTables } from "../../../../db/auth";
import { listBuildAccess } from "../../../../db/buildAccess";
import { guardAuthRequest } from "../../../../db/authRateLimit";

export async function GET(request: Request) {
  const gate = await guardAuthRequest(request, "token");
  if (gate instanceof Response) return gate;
  request = gate;
  await ensureAuthTables();
  const user = await authenticatedLauncherUser(request);
  // Closed until an approved staff grant and assurance can authorize the bypass.
  const technicalAccess = false;
  const rows = await listBuildAccess();
  return Response.json({
    authenticated: Boolean(user),
    technicalAccess,
    builds: Object.fromEntries(rows.map(row => [row.build_id, {
      mode: row.mode,
      message: row.message,
      allowed: row.mode === "OPEN" || technicalAccess,
      updatedAt: row.updated_at,
    }])),
  }, { headers: { "Cache-Control": "no-store" } });
}
