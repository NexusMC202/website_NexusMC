/** Offline contract probe only. No imports, policy grants, storage or effects.
 * All facts supplied here are synthetic/untrusted hints, never verified authority.
 * D03 is unapproved: even a completely well-formed probe must remain denied.
 */
export type HostingProbeReason =
  | "MISSING_SUBJECT" | "INVALID_RESOURCE" | "UNSUPPORTED_OPERATION"
  | "MISSING_CONTEXT" | "CONTEXT_MISMATCH" | "CONTRACT_UNCONFIRMED"
  | "RESOURCE_UNCONFIRMED" | "UNKNOWN_REQUIRES_RECONCILIATION"
  | "POLICY_NOT_APPROVED" | "INVALID_INPUT" | "SCENARIO_INVALID"
  | "ACCESS_REVOKED" | "STALE_GENERATION" | "MODEL_MISMATCH";

export interface HostingProbeDecision {
  readonly allowed: false;
  readonly effect: "NONE";
  readonly reason: HostingProbeReason;
}

/** Interfaces describe offline probes, not an execution capability or endpoint. */
export interface OfflineHostingPort {
  inspect(input: unknown): HostingProbeDecision;
  prepare(input: unknown): HostingProbeDecision;
  dispatch(input: unknown): HostingProbeDecision;
  reconcile(input: unknown): HostingProbeDecision;
}

function deny(reason: HostingProbeReason): HostingProbeDecision {
  return Object.freeze({ allowed: false, effect: "NONE", reason });
}

function record(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

// Do not invoke input getters or inherited authority/adapter properties.
function field(value: unknown, key: string): unknown {
  if (!record(value)) return undefined;
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  return descriptor && Object.hasOwn(descriptor, "value") ? descriptor.value : undefined;
}

function identifier(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

export function probeHostingRequest(input: unknown): HostingProbeDecision {
  try {
    if (!record(input)) return deny("INVALID_INPUT");
    const subject = field(input, "subject");
    const subjectId = field(subject, "id"), tenantId = field(subject, "tenantId");
    if (!identifier(subjectId) || !identifier(tenantId)) return deny("MISSING_SUBJECT");

    const resource = field(input, "resource");
    const resourceId = field(resource, "id"), model = field(resource, "model");
    const generation = field(resource, "generation");
    if (!identifier(resourceId) || typeof model !== "string" ||
        !["NEXUS_OWNED", "CUSTOMER_EXTERNAL"].includes(model) ||
        typeof generation !== "number" || !Number.isSafeInteger(generation) || generation < 1) {
      return deny("INVALID_RESOURCE");
    }
    // Vocabulary only, not permission IDs or the proposed model A/B grant matrix.
    const operation = field(input, "operation");
    if (typeof operation !== "string" || !["status", "start", "stop", "restart", "console"].includes(operation)) {
      return deny("UNSUPPORTED_OPERATION");
    }
    const context = field(input, "context");
    if (!record(context)) return deny("MISSING_CONTEXT");
    if (field(context, "subjectId") !== subjectId || field(context, "tenantId") !== tenantId ||
        field(context, "resourceId") !== resourceId || field(context, "generation") !== generation) {
      return deny("CONTEXT_MISMATCH");
    }
    if (field(context, "contractStatus") !== "CONFIRMED") return deny("CONTRACT_UNCONFIRMED");
    if (field(resource, "proofStatus") !== "CONFIRMED") return deny("RESOURCE_UNCONFIRMED");
    if (field(context, "operationOutcome") === "UNKNOWN") return deny("UNKNOWN_REQUIRES_RECONCILIATION");
    // CONFIRMED labels above are only diagnostic fixture data. They authorize nothing.
    return deny("POLICY_NOT_APPROVED");
  } catch {
    return deny("INVALID_INPUT");
  }
}

const offlinePort: OfflineHostingPort = Object.freeze({
  inspect: probeHostingRequest,
  prepare: probeHostingRequest,
  dispatch: probeHostingRequest,
  reconcile: probeHostingRequest,
});

/** Intentionally accepts no executor, resolver, configuration or grant callback. */
export function createOfflineHostingPort(): OfflineHostingPort {
  return offlinePort;
}

/** Test-driver controls only: no live registry, membership, grant or dispatch.
 * The seed is fictional, copied into private memory and never trusted by production.
 * A changed fixture is not authorization or a confirmed provider result.
 */
export interface OfflineHostingScenario {
  readonly port: OfflineHostingPort;
  advanceFixtureGeneration(resourceId: string, generation: number): boolean;
  revokeFixtureResource(resourceId: string): boolean;
  markHypotheticalLoss(resourceId: string, generation: number, operationKey: string): boolean;
  resolveHypotheticalLoss(input: unknown): boolean;
}

interface FixtureResource {
  tenantId: string;
  model: string;
  generation: number;
  revoked: boolean;
}

export function createOfflineHostingScenario(seed: unknown): OfflineHostingScenario {
  const resources = new Map<string, FixtureResource>();
  const unresolved = new Map<string, { generation: number; operationKey: string }>();
  let subjectId: unknown, tenantId: unknown, valid = false;
  try {
    subjectId = field(field(seed, "subject"), "id");
    tenantId = field(field(seed, "subject"), "tenantId");
    const rows = field(seed, "resources");
    if (identifier(subjectId) && identifier(tenantId) && Array.isArray(rows) && rows.length > 0) {
      valid = true;
      for (const row of rows) {
        const id = field(row, "id"), owner = field(row, "tenantId");
        const model = field(row, "model"), generation = field(row, "generation"), revoked = field(row, "revoked");
        if (!identifier(id) || !identifier(owner) || typeof model !== "string" ||
            !["NEXUS_OWNED", "CUSTOMER_EXTERNAL"].includes(model) ||
            typeof generation !== "number" || !Number.isSafeInteger(generation) || generation < 1 ||
            typeof revoked !== "boolean" || resources.has(id)) {
          valid = false;
          break;
        }
        resources.set(id, { tenantId: owner, model, generation, revoked });
      }
    }
  } catch { valid = false; }
  if (!valid) resources.clear();

  const inspect = (input: unknown): HostingProbeDecision => {
    try {
      if (!valid) return deny("SCENARIO_INVALID");
      const basic = probeHostingRequest(input);
      if (basic.reason !== "POLICY_NOT_APPROVED" && basic.reason !== "UNKNOWN_REQUIRES_RECONCILIATION") return basic;
      if (field(field(input, "subject"), "id") !== subjectId ||
          field(field(input, "subject"), "tenantId") !== tenantId) return deny("CONTEXT_MISMATCH");
      const requestResource = field(input, "resource");
      const id = field(requestResource, "id");
      if (!identifier(id)) return deny("INVALID_RESOURCE");
      const current = resources.get(id);
      if (!current || current.tenantId !== tenantId) return deny("CONTEXT_MISMATCH");
      if (current.model !== field(requestResource, "model")) return deny("MODEL_MISMATCH");
      if (current.revoked) return deny("ACCESS_REVOKED");
      if (current.generation !== field(requestResource, "generation")) return deny("STALE_GENERATION");
      // Resource-wide fence is not indexed by caller action/key. Advancing a
      // generation never silently clears an unresolved hypothetical effect.
      if (unresolved.has(id)) return deny("UNKNOWN_REQUIRES_RECONCILIATION");
      return basic; // Always denied, including after fixture reconciliation.
    } catch { return deny("INVALID_INPUT"); }
  };
  return Object.freeze({
    port: Object.freeze({ inspect, prepare: inspect, dispatch: inspect, reconcile: inspect }),
    advanceFixtureGeneration(id: string, generation: number): boolean {
      const current = resources.get(id);
      if (!valid || !current || !Number.isSafeInteger(generation) || generation <= current.generation) return false;
      current.generation = generation;
      return true;
    },
    revokeFixtureResource(id: string): boolean {
      const current = resources.get(id);
      if (!valid || !current) return false;
      current.revoked = true;
      return true;
    },
    markHypotheticalLoss(id: string, generation: number, operationKey: string): boolean {
      const current = resources.get(id);
      if (!valid || !current || current.revoked || current.generation !== generation ||
          !identifier(operationKey) || unresolved.has(id)) return false;
      unresolved.set(id, { generation, operationKey });
      return true; // Test assumption only; nothing was sent.
    },
    resolveHypotheticalLoss(input: unknown): boolean {
      try {
        const id = field(input, "resourceId");
        if (!valid || !identifier(id)) return false;
        const pending = unresolved.get(id);
        if (!pending || pending.generation !== field(input, "generation") ||
            pending.operationKey !== field(input, "operationKey") ||
            field(input, "outcome") !== "CONFIRMED_FIXTURE_ONLY") return false;
        unresolved.delete(id);
        return true; // Clears only a fictional fence, never authorizes dispatch.
      } catch { return false; }
    },
  });
}
