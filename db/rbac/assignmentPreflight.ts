import { ROLE_RANK } from './evaluator';
/** Offline rejection-only preflight. No persistence, grant or acceptance API.
 * Role fields are not verified identity/MFA/agreement/approval evidence.
 */
export function assignmentPreflight(input: {
  actorId: string; actorRole: unknown; targetId: string; targetRole: unknown;
  project: unknown; issuedAt: number; expiresAt: number; now: number;
}): { allowed: false; reason: string } {
  const deny = (reason:string) => ({allowed:false as const,reason});
  if (!input.actorId || !input.targetId || input.actorId===input.targetId) return deny('SELF_ASSIGNMENT_FORBIDDEN');
  if (input.actorRole!=='Owner') return deny('ISSUER_NOT_ELIGIBLE');
  if (typeof input.targetRole!=='string' || !Object.hasOwn(ROLE_RANK,input.targetRole) || input.targetRole==='Helper') return deny('TARGET_ROLE_INVALID');
  if (input.targetRole==='Owner') return deny('OWNER_BOOTSTRAP_REQUIRED');
  if (typeof input.project!=='string' || !['NEXUS','Gearmorph'].includes(input.project)) return deny('SCOPE_INVALID');
  if (![input.issuedAt,input.expiresAt,input.now].every(x=>Number.isSafeInteger(x)&&x>=0) || input.issuedAt>input.now || input.expiresAt<=input.now || input.expiresAt<=input.issuedAt) return deny('ASSIGNMENT_TIME_INVALID');
  // No boolean flags, rank or five-minute timestamp alone prove re-auth.
  return deny('VERIFIED_LIFECYCLE_PREREQUISITES_UNAVAILABLE');
}
