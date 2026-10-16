import { env } from "cloudflare:workers";
import { authenticatedUser, ensureAuthTables } from "../../../../db/auth";
import { safeJson } from "../../../../db/store";
export async function GET(request: Request) {
  await ensureAuthTables();
  const user = await authenticatedUser(request);
  const now = Date.now();
  const rows = await env.DB.prepare(
    "SELECT * FROM products WHERE available=1 AND status!='ARCHIVED' AND (starts_at IS NULL OR starts_at<=?) AND (ends_at IS NULL OR ends_at>?) ORDER BY category,sort_order,display_name",
  )
    .bind(now, now)
    .all<Record<string, string | number | null>>();
  let owned = new Set<string>();
  if (user) {
    const e = await env.DB.prepare(
      "SELECT resource_id FROM entitlements WHERE user_id=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?)",
    )
      .bind(user.id, now)
      .all<{ resource_id: string }>();
    owned = new Set(e.results.map((x) => x.resource_id));
  }
  return Response.json({
    products: rows.results.map((p) => ({
      ...p,
      metadata: safeJson(String(p.metadata_json ?? "{}")),
      owned: Number(p.permanent) === 1 && owned.has(String(p.id)),
      storeStatus: Number(p.permanent) === 1 && owned.has(String(p.id)) ? "OWNED" : p.status,
    })),
  });
}
