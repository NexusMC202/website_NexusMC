import { env } from "cloudflare:workers";
import { createHmac } from "node:crypto";

export const CLAIM_SQL = "INSERT INTO auth_rate_limits (bucket,hits,expires_at) VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<? RETURNING hits";
const policies = {
  login: { seconds: 900, ip: 90, identity: 15 },
  register: { seconds: 3600, ip: 30, identity: 8 },
  code: { seconds: 3600, ip: 30, identity: 5 },
  verify: { seconds: 900, ip: 60, identity: 5 },
  token: { seconds: 60, ip: 300, identity: 60 },
};

function reply(status: number, error: string, retry?: number) {
  return Response.json({ error }, { status, headers: {
    "Cache-Control": "no-store", ...(retry ? { "Retry-After": String(retry) } : {}),
  } });
}

/** Durable atomic counters; no per-isolate map or trusting X-Forwarded-For. */
export async function guardAuthRequest(request: Request, group: keyof typeof policies): Promise<Request | Response> {
  const origin=request.headers.get('origin');
  if(request.method!=='GET'&&request.method!=='HEAD'&&origin&&origin!==new URL(request.url).origin)return reply(403,'INVALID_ORIGIN');
  const policy = policies[group];
  const now = Date.now();
  const window = Math.floor(now / (policy.seconds * 1000));
  const expiry = (window + 1) * policy.seconds * 1000;
  const retry = Math.max(1, Math.ceil((expiry - now) / 1000));
  const bindingPepper = "PASSWORD_PEPPER" in env && typeof env.PASSWORD_PEPPER === "string" ? env.PASSWORD_PEPPER : undefined;
  const pepper = process.env.PASSWORD_PEPPER ?? bindingPepper;
  if (!pepper) return reply(503, "Сервис входа временно недоступен.");
  const hash = (kind: string, value: string) => createHmac("sha256", pepper).update(`${kind}:${value}`).digest("hex");
  async function claim(kind: string, value: string, limit: number) {
    return !!await env.DB.prepare(CLAIM_SQL)
      .bind(`${group}:${window}:${hash(kind, value)}`, expiry, limit).first<{ hits: number }>();
  }
  try {
    // Bounded maintenance; live counters are never removed.
    await env.DB.prepare("DELETE FROM auth_rate_limits WHERE bucket IN (SELECT bucket FROM auth_rate_limits WHERE expires_at<? LIMIT 100)").bind(now).run();
    if (!await claim("ip", request.headers.get("cf-connecting-ip") ?? "unknown", policy.ip)) {
      return reply(429, "Слишком много запросов. Повторите позже.", retry);
    }
    let fields: Record<string, string> = {};
    if (request.method !== "GET" && request.body) {
      const reader = request.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > 64 * 1024) { await reader.cancel(); return reply(413, "Запрос слишком большой."); }
          chunks.push(value);
        }
      } finally { reader.releaseLock(); }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
      const copy = new Request(request.url, { method: request.method, headers: request.headers, body: bytes });
      if (size) {
        try {
          if (copy.headers.get("content-type")?.includes("multipart/form-data")) {
            fields = Object.fromEntries(await copy.clone().formData()) as Record<string, string>;
          } else {
            fields = await copy.clone().json();
          }
          if (!fields || Array.isArray(fields) || typeof fields !== "object"
              || Object.values(fields).some(value => typeof value !== "string" || value.length > 1024)) {
            return reply(400, "Некорректные поля запроса.");
          }
        } catch { return reply(400, "Некорректный формат запроса."); }
      }
      request = copy;
    }
    const identity = (fields.identifier || fields.email || "").trim().toLowerCase();
    const device = (fields.deviceId || "").trim();
    const challenge = fields.challengeId || "";
    const bearer = request.headers.get("authorization") || request.headers.get("cookie") || "";
    for (const [kind, value] of [["account", identity], ["device", device], ["challenge", challenge], ["token", bearer]]) {
      if (value && !await claim(kind, value, policy.identity)) return reply(429, "Слишком много запросов. Повторите позже.", retry);
    }
    return request;
  } catch {
    // Limiter/storage failure must not turn into an unlimited login endpoint.
    return reply(503, "Сервис входа временно недоступен.");
  }
}
