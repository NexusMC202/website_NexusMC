import { env } from "cloudflare:workers";

export const ORDER_STATUSES = new Set([
  "PENDING",
  "PAID",
  "FAILED",
  "CANCELED",
  "REFUNDED",
]);
export type StoreProduct = Record<string, string | number | null>;
export async function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now(),
    start = now - windowMs;
  if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(windowMs) || windowMs < 1) return false;
  const row = await env.DB.prepare(
    `INSERT INTO api_rate_limits(key,window_start,count) VALUES(?,?,1)
     ON CONFLICT(key) DO UPDATE SET
       window_start=CASE WHEN window_start<? THEN excluded.window_start ELSE window_start END,
       count=CASE WHEN window_start<? THEN 1 ELSE count+1 END
     WHERE window_start<? OR count<? RETURNING count`,
  ).bind(key, now, start, start, start, limit).first();
  return row !== null;
}
export async function audit(
  actor: string | null,
  action: string,
  targetType: string,
  targetId: string,
  detail: unknown = {},
) {
  await env.DB.prepare("INSERT INTO store_audit_log VALUES (?,?,?,?,?,?,?)")
    .bind(
      crypto.randomUUID(),
      actor,
      action,
      targetType,
      targetId,
      JSON.stringify(detail),
      Date.now(),
    )
    .run();
}
export async function activeEntitlements(userId: string) {
  const now = Date.now();
  return env.DB.prepare(
    "SELECT id,type,resource_id,source,source_id,granted_at,expires_at,metadata_json FROM entitlements WHERE user_id=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?) ORDER BY granted_at DESC",
  )
    .bind(userId, now)
    .all<Record<string, string | number | null>>();
}
/** Legacy grant entry point is closed: verified payments use the atomic order settlement path. */
export async function grantProduct(_userId:string,_productId:string,_source:"PURCHASE"|"SUBSCRIPTION"|"EVENT"|"GIFT"|"STAFF"|"SYSTEM",_sourceId:string,_expiresAt:number|null):Promise<string> {
  void [_userId,_productId,_source,_sourceId,_expiresAt];
  throw new Error("ENTITLEMENT_AUTHORITY_REQUIRED");
}
export async function revokeOrderEntitlements(_orderId:string):Promise<void> {
  void _orderId;
  throw new Error("REFUND_POLICY_UNAPPROVED");
}
export async function activateOrder(_orderId:string,_providerPaymentId:string):Promise<void> {
  void [_orderId,_providerPaymentId];
  throw new Error("PAYMENT_VERIFICATION_REQUIRED");
}
export async function isAdmin(userId: string) {
  const row = await env.DB.prepare("SELECT is_admin FROM users WHERE id=?")
    .bind(userId)
    .first<{ is_admin: number }>();
  return row?.is_admin === 1;
}
export function safeJson(value: string | null | undefined) {
  try {
    return JSON.parse(value || "{}");
  } catch {
    return {};
  }
}
