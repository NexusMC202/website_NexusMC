import { evaluate } from './evaluator';
import { SupportError } from '../support/service';
import type { Permission } from './permissions';

/** Called only with an authenticated server principal; never with request JSON. */
export async function requireOwnTicketRead(db: D1Database, principal: {
  id: string; session_expires_at: unknown;
}, ticketId?: string) {
  return requireOwnTicketPermission(db, principal, 'ticket.read.own', ticketId);
}

export async function requireOwnTicketPermission(db: D1Database, principal: {
  id: string; session_expires_at: unknown;
}, permission: Permission, ticketId?: string) {
  const now = Date.now();
  const account = await db.prepare('SELECT status FROM users WHERE id=?').bind(principal.id).first<{status:string}>();
  const roles = await db.prepare('SELECT role_id FROM nexus_rbac_role_assignments WHERE user_id=? AND project_id=? AND revoked_at IS NULL AND expires_at>?')
    .bind(principal.id, 'NEXUS', now).all<{role_id:string}>();
  // User is the normative baseline of an active account. Staff is NOT inferred
  // from is_admin or granted without an assignment and implemented staff gates.
  const role = roles.results.length === 0 ? 'User' : roles.results.length === 1 ? roles.results[0].role_id : 'AMBIGUOUS_ROLE';
  const denied = await db.prepare('SELECT id FROM nexus_rbac_denies WHERE user_id=? AND project_id=? AND permission_id IN (?,?) AND revoked_at IS NULL AND expires_at>? AND (resource_id IS NULL OR resource_id=?) LIMIT 1')
    .bind(principal.id, 'NEXUS', permission, '*', now, ticketId ?? '').first();
  let ownerId = principal.id;
  if (ticketId) {
    const ticket = await db.prepare('SELECT owner_id FROM nexus_support_tickets WHERE id=? AND owner_id=?')
      .bind(ticketId, principal.id).first<{owner_id:string}>();
    if (!ticket) throw new SupportError('TICKET_NOT_FOUND', 404);
    ownerId = ticket.owner_id;
  }
  const decision = evaluate({ permission, role, accountId: principal.id,
    accountActive: account?.status === 'active', sessionExpiresAt: Number(principal.session_expires_at),
    project: 'NEXUS', resourceProject: 'NEXUS', ownerId, explicitDeny: !!denied, now });
  if (!decision.allowed) throw new SupportError('RBAC_FORBIDDEN', 403);
  // A resource-specific deny must also exclude list rows without leaking counts.
  if (!ticketId && await db.prepare('SELECT id FROM nexus_rbac_denies WHERE user_id=? AND project_id=? AND permission_id IN (?,?) AND revoked_at IS NULL AND expires_at>? LIMIT 1')
    .bind(principal.id, 'NEXUS', permission, '*', now).first()) throw new SupportError('RBAC_FORBIDDEN', 403);
}
