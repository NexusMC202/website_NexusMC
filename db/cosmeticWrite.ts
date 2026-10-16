/** Credit-only writes are closed until durable payload-bound receipts exist. Balances are preserved. */
/** SQL predicates are evaluated inside the same D1 batch as the mutation and debit. */
export function cosmeticWriteFence(userId: string, sessionId: string, now: number, key: string | null, kind: 'CUSTOM_TAG' | 'NICKNAME_DESIGN', glyph = 'DEFAULT') {
  if (!['CUSTOM_TAG', 'NICKNAME_DESIGN'].includes(kind)) throw new Error('INVALID_CREDIT_KIND');
  const keys: Record<string, number> = { TAG_CUSTOM: 999, NAME_COLOR_CUSTOM: 2, NAME_GRADIENT: 3, NAME_RAINBOW: 4, NAME_GLYPH: 3 };
  const owned = (permission: string | null) => {
    if (permission === null) return '1';
    if (!Object.hasOwn(keys, permission)) throw new Error('INVALID_COSMETIC_PERMISSION');
    return `(EXISTS (SELECT 1 FROM user_entitlements e WHERE e.user_id=users.id AND e.entitlement_key='${permission}' AND (e.expires_at IS NULL OR e.expires_at>${now})) OR COALESCE((SELECT CASE s.plan_id WHEN 'supporter' THEN 1 WHEN 'plus' THEN 2 WHEN 'prime' THEN 3 WHEN 'legend' THEN 4 ELSE 0 END FROM subscriptions s WHERE s.user_id=users.id AND s.status IN ('ACTIVE','CANCELED') AND s.current_period_end>${now} ORDER BY s.current_period_end DESC LIMIT 1),0)>=${keys[permission]})`;
  };
  if (!Number.isSafeInteger(now) || now < 0) throw new Error('INVALID_TIME');
  const ownership = owned(key);
  const predicate = `users.status='active' AND EXISTS (SELECT 1 FROM sessions s WHERE s.id=? AND s.user_id=users.id AND s.expires_at>? AND s.remaining_entries>0) AND (${ownership}) AND ${glyph === 'DEFAULT' ? '1' : owned('NAME_GLYPH')}`;
  return {
    predicate,
    bindings: [sessionId, now],
    debitSql: `UPDATE server_design_credits SET balance=balance-1,updated_at=? WHERE user_id=? AND server_id='main' AND kind='${kind}' AND balance>0 AND changes()>0 AND EXISTS (SELECT 1 FROM users WHERE users.id=server_design_credits.user_id AND NOT ${ownership})`,
    debitBindings: [now, userId],
  };
}
