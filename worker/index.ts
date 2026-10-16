import {beginEffect,uploadedEffect,bindEffect,orphanEffect,effectFence,retireUnreferenced,type UploadEffect} from '../db/uploadEffects';
import {boundedBody,uploadLimit,UploadError} from '../db/uploadSecurity';
/** Cloudflare Worker entry point for the vinext-starter template. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  SKINS: R2Bucket;
  FIGURA_BRIDGE_SECRET?: string;
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
}

const FIGURA_PREFIX = "/api/figura";
const FIGURA_MAX_AVATAR = 1024 * 1024;
const FIGURA_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function figuraText(body: string, status = 200, type = "text/plain"): Response {
  return new Response(body, { status, headers: { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}

function bytesToHex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256(value: string | ArrayBuffer): Promise<string> {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  return bytesToHex(await crypto.subtle.digest("SHA-256", bytes));
}

function secureEqual(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= a[index] ^ b[index];
  return difference === 0;
}

async function figuraSession(request: Request, env: Env): Promise<{ uuid: string; tokenHash: string; owner: string } | null> {
  const token = request.headers.get("token");
  if (!token || token.length > 256) return null;
  const tokenHash = await sha256(token);
  const row = await env.DB.prepare("SELECT f.player_uuid,u.id AS owner_id FROM figura_sessions f JOIN users u ON lower(u.minecraft_uuid)=lower(f.player_uuid) WHERE f.token_hash=? AND f.expires_at>? AND u.status='active'")
    .bind(tokenHash, Date.now()).first<{ player_uuid: string; owner_id:string }>();
  return row ? { uuid: row.player_uuid, tokenHash, owner:row.owner_id } : null;
}

async function handleFigura(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.slice(FIGURA_PREFIX.length) || "/";

  if (request.method === "POST" && path === "/session") {
    const expected = env.FIGURA_BRIDGE_SECRET || "";
    const supplied = request.headers.get("x-nexus-bridge-token") || "";
    if (!expected || !secureEqual(expected, supplied)) return figuraText("unauthorized", 401);
    const body = await request.json().catch(() => null) as { uuid?: string } | null;
    const uuid = body?.uuid?.toLowerCase() || "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(uuid)) return figuraText("bad request", 400);
    const random = crypto.getRandomValues(new Uint8Array(32));
    const token = btoa(String.fromCharCode(...random)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
    const now = Date.now();
    const issued=await env.DB.batch([
      env.DB.prepare("DELETE FROM figura_sessions WHERE expires_at<=? OR player_uuid=?").bind(now, uuid),
      env.DB.prepare("INSERT INTO figura_sessions(token_hash,player_uuid,expires_at,created_at) SELECT ?,?,?,? FROM users WHERE lower(minecraft_uuid)=lower(?) AND status='active' RETURNING player_uuid")
        .bind(await sha256(token), uuid, now + FIGURA_TOKEN_TTL_MS, now,uuid),
    ]);
    if(issued[1].results.length!==1)return figuraText("unauthorized",401);
    return Response.json({ token }, { headers: { "Cache-Control": "no-store" } });
  }

  const session = await figuraSession(request, env);
  if (!session) return figuraText("unauthorized", 401);
  const writeFence="EXISTS(SELECT 1 FROM figura_sessions f JOIN users u ON lower(u.minecraft_uuid)=lower(f.player_uuid) WHERE f.token_hash=? AND f.player_uuid=? AND f.expires_at>? AND u.status='active')";
  if (request.method === "GET" && path === "/") return figuraText("ok");
  if (request.method === "GET" && path === "/limits") return figuraText('{"rate":{"upload":10,"download":100},"limits":{"maxAvatarSize":1048576}}', 200, "application/json");
  if (request.method === "GET" && path === "/version") return figuraText('{"release":"0.1.6","prerelease":"0.1.6"}', 200, "application/json");
  if (request.method === "GET" && path === "/motd") return figuraText("NEXUS Figura");

  if (request.method === "PUT" && path === "/avatar") {
    let data:ArrayBuffer;
    try{await uploadLimit(env.DB,session.uuid,'figura',10);const bytes=await boundedBody(request,FIGURA_MAX_AVATAR);data=bytes.slice().buffer;}
    catch(e){const error=e instanceof UploadError?e:new UploadError('UPLOAD_UNAVAILABLE',503);return figuraText(error.code,error.status);}
    if (!data.byteLength || data.byteLength > FIGURA_MAX_AVATAR) return figuraText("too large", 413);
    const hash = await sha256(data);
    let effect:UploadEffect|undefined;
    try{
     effect=await beginEffect(env.DB,session.owner,'figura',session.uuid);
     await env.SKINS.put(effect.key,data,{httpMetadata:{contentType:'application/octet-stream'},customMetadata:{sha256:hash}});
     await uploadedEffect(env.DB,effect);
     const result=await env.DB.batch([
      env.DB.prepare("INSERT INTO figura_avatars(player_uuid,object_key,sha256,equipped,updated_at) SELECT ?,?,?,?,? WHERE "+writeFence+" AND "+effectFence()+" ON CONFLICT(player_uuid) DO UPDATE SET object_key=excluded.object_key,sha256=excluded.sha256,equipped=1,updated_at=excluded.updated_at RETURNING player_uuid")
       .bind(session.uuid,effect.key,hash,1,Date.now(),session.tokenHash,session.uuid,Date.now(),effect.id,effect.key),
      bindEffect(env.DB,effect),
     ]);
     if(!result[0].meta.changes){await orphanEffect(env.DB,effect);return figuraText('unauthorized',401);}
     await retireUnreferenced(env.DB,session.owner,'figura',session.uuid);
    }catch{if(effect)try{await orphanEffect(env.DB,effect);}catch{/* Inspect durable ledger; never blindly retry. */}return figuraText('UPLOAD_RECONCILIATION_REQUIRED',503);}
    return figuraText("ok");
  }
  if (request.method === "DELETE" && path === "/avatar") {
    const row = await env.DB.prepare("DELETE FROM figura_avatars WHERE player_uuid=? AND "+writeFence+" RETURNING object_key").bind(session.uuid,session.tokenHash,session.uuid,Date.now()).first<{ object_key: string }>();
    if (row) await retireUnreferenced(env.DB,session.owner,'figura',session.uuid);
    if(!row&& !await figuraSession(request,env))return figuraText('unauthorized',401);
    return figuraText("ok");
  }
  if (request.method === "POST" && path === "/equip") {
    const body = await request.json().catch(() => null) as Array<{ owner?: string; id?: string }> | null;
    if (!Array.isArray(body) || body.length > 1 || (body.length === 1 && (body[0].owner?.toLowerCase() !== session.uuid || body[0].id !== "avatar"))) return figuraText("bad request", 400);
    if (body.length === 1) {
      const exists = await env.DB.prepare("SELECT 1 ok FROM figura_avatars WHERE player_uuid=?").bind(session.uuid).first();
      if (!exists) return figuraText("not found", 404);
    }
    const saved=await env.DB.prepare("UPDATE figura_avatars SET equipped=? WHERE player_uuid=? AND "+writeFence+" RETURNING player_uuid").bind(body.length, session.uuid,session.tokenHash,session.uuid,Date.now()).first();
    if(!saved&&body.length)return figuraText('unauthorized',401);
    return figuraText("ok");
  }

  const match = path.match(/^\/([0-9a-f-]{36})(?:\/(avatar))?$/i);
  if (!match) return figuraText("not found", 404);
  const uuid = match[1].toLowerCase();
  const row = await env.DB.prepare("SELECT object_key,sha256,equipped,updated_at FROM figura_avatars WHERE player_uuid=?").bind(uuid).first<{ object_key: string; sha256: string; equipped: number; updated_at: number }>();
  if (!match[2]) return Response.json({
    equipped: row?.equipped ? [{ owner: uuid, id: "avatar", hash: row.sha256 }] : [],
    equippedBadges: { pride: [], special: [] },
  }, { headers: { "Cache-Control": "no-store" } });
  if (!row) return figuraText("not found", 404);
  const object = await env.SKINS.get(row.object_key);
  if (!object) {
    ctx.waitUntil(env.DB.prepare("DELETE FROM figura_avatars WHERE player_uuid=? AND object_key=? AND updated_at=?").bind(uuid,row.object_key,row.updated_at).run());
    return figuraText("not found", 404);
  }
  return new Response(object.body, { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "private, max-age=60", "X-Content-Type-Options": "nosniff" } });
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

// Image security config. SVG sources with .svg extension auto-skip the
// optimization endpoint on the client side (served directly, no proxy).
// To route SVGs through the optimizer (with security headers), set
// dangerouslyAllowSVG: true in next.config.js and uncomment below:
// const imageConfig: ImageConfig = { dangerouslyAllowSVG: true };

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === FIGURA_PREFIX || url.pathname.startsWith(`${FIGURA_PREFIX}/`)) {
      return handleFigura(request, env, ctx);
    }

    if (url.pathname === "/_vinext/image") {
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return handleImageOptimization(request, {
        fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))),
        transformImage: async (body, { width, format, quality }) => {
          const result = await env.IMAGES.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
          return result.response();
        },
      }, allowedWidths);
    }

    return handler.fetch(request, env, ctx);
  },
};

export default worker;
