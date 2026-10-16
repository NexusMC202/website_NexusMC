import { isPermission } from "./permissions";

export const ROLE_RANK = {
  Owner: 100, "Co-owner": 90, ChiefAdministrator: 80, Administrator: 70,
  TechnicalAdministrator: 70, EventAdministrator: 60, ChiefModerator: 50,
  Moderator: 40, Helper: 30, User: 0,
} as const;
export type Role = keyof typeof ROLE_RANK;
export type Decision = { allowed: boolean; reason: string };
/** Server-derived facts only. This evaluator must never accept client role claims. */
export interface Evaluation {
  permission: unknown;
  role: unknown;
  accountId: string;
  accountActive: boolean;
  sessionExpiresAt: number;
  project: string;
  resourceProject: string;
  ownerId: string;
  explicitDeny: boolean;
  now: number;
}

/** Conservative foundation: workflows without implemented constraints stay closed.
 * Rank and legacy is_admin are deliberately not grants.
 */
export function evaluate(input: Evaluation): Decision {
  const deny = (reason: string): Decision => ({ allowed: false, reason });
  if (!isPermission(input.permission)) return deny("UNKNOWN_PERMISSION");
  if (typeof input.role !== "string" || !Object.hasOwn(ROLE_RANK, input.role)) return deny("UNKNOWN_ROLE");
  if (!input.accountId || input.accountActive !== true || !Number.isFinite(input.now) ||
      !Number.isFinite(input.sessionExpiresAt) || input.sessionExpiresAt <= input.now) return deny("INACTIVE_SESSION");
  if (input.explicitDeny !== false) return deny("EXPLICIT_DENY");
  if (input.role === "Helper") return deny("ROLE_DISABLED");
  if (!["NEXUS", "Gearmorph"].includes(input.project) || input.project !== input.resourceProject) return deny("OUTSIDE_SCOPE");
  // User ownership only. Callers must preserve state/version/rate-limit checks
  // and durable mutation audit; this is not a staff grant or workflow bypass.
  if (input.role === "User" && ["ticket.read.own", "ticket.reply", "ticket.close", "ticket.reopen", "ticket.version.check"].includes(input.permission)) {
    return input.ownerId === input.accountId
      ? { allowed: true, reason: "OWN_TICKET" } : deny("OUTSIDE_SCOPE");
  }
  return deny("POLICY_NOT_IMPLEMENTED");
}
