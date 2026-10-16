import { cosmeticReplay } from '../../../../db/cosmeticReplay';
import { env } from "cloudflare:workers";
import { authenticatedUser, ensureAuthTables, readSessionId } from "../../../../db/auth";
import { hasNameEntitlement } from "../../../../db/nameStyles";

const HEX_COLOR = /^#[0-9A-F]{6}$/;

export async function PATCH(request: Request) {
  const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return Response.json({error:'INVALID_ORIGIN'},{status:403});
  if(!request.headers.get('content-type')?.startsWith('application/json'))return Response.json({error:'JSON_REQUIRED'},{status:415});
  await ensureAuthTables();
  const user = await authenticatedUser(request);
  if (!user) return Response.json({ error: "Требуется авторизация." }, { status: 401 });
  const body = await request.json().catch(() => null) as { color?: unknown } | null;
  const color = typeof body?.color === "string" ? body.color.trim().toUpperCase() : "";
  if (!HEX_COLOR.test(color)) return Response.json({ error: "Введите HEX-код в формате #A855F7." }, { status: 400 });
  if (!(await hasNameEntitlement(user.id, "NAME_COLOR_CUSTOM"))) return Response.json({ error: "Цвет ника нужно купить или получить по подписке NEXUS PLUS." }, { status: 403 });
  const now=Date.now();
  const fence={predicate:"status='active' AND EXISTS(SELECT 1 FROM sessions s WHERE s.id=? AND s.user_id=users.id AND s.expires_at>? AND s.remaining_entries>0) AND (EXISTS(SELECT 1 FROM user_entitlements e WHERE e.user_id=users.id AND e.entitlement_key='NAME_COLOR_CUSTOM' AND (e.expires_at IS NULL OR e.expires_at>?)) OR COALESCE((SELECT CASE plan_id WHEN 'plus' THEN 2 WHEN 'prime' THEN 3 WHEN 'legend' THEN 4 ELSE 0 END FROM subscriptions WHERE user_id=users.id AND status IN ('ACTIVE','CANCELED') AND current_period_end>? ORDER BY current_period_end DESC LIMIT 1),0)>=2)",bindings:[readSessionId(request)??'',now,now,now]};
  return cosmeticReplay(env.DB,request,user.id,readSessionId(request)??'','name-color',{color},{ok:true,activeNameColor:color},fence,(predicate,event)=>[
    env.DB.prepare(`UPDATE users SET active_name_color=?,name_style_mode='COLOR' WHERE id=? AND ${predicate}`).bind(color,user.id,...fence.bindings),
    env.DB.prepare("INSERT INTO user_activity SELECT ?,?,'name_color',?,'website',? WHERE changes()>0").bind(event,user.id,`Изменён цвет ника на ${color}`,now),
  ],body);
}
