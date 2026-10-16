/** Configuration admission only. Never forwards requests or grants access. */
export type RegionalEntryPlan = Readonly<{
  state: 'DISABLED' | 'CONFIGURED_NOT_ADMITTED';
  publicOrigin: string | null;
  upstreamOrigin: string | null;
  canForward: false;
}>;

export class RegionalEntryConfigurationError extends Error {
  constructor() { super('REGIONAL_ENTRY_INVALID_CONFIGURATION'); }
}

function invalid(): never { throw new RegionalEntryConfigurationError(); }

function exactOrigin(value: unknown): string {
  if (typeof value !== 'string' || value.length > 253 || !/^https:\/\/[a-z0-9.-]+$/.test(value)) invalid();
  let url: URL;
  try { url = new URL(value); } catch { return invalid(); }
  if (url.origin !== value || url.username || url.password || url.port || url.pathname !== '/') invalid();
  const labels = url.hostname.split('.');
  if (labels.length < 2 || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) invalid();
  if (/^\d+(?:\.\d+){3}$/.test(url.hostname) || labels.includes('localhost')) invalid();
  return value;
}

/** Strict public, non-secret JSON contract. Unknown keys and truthy flags fail closed. */
export function regionalEntryPlan(input: unknown): RegionalEntryPlan {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid();
  const config = input as Record<string, unknown>;
  if (Object.keys(config).sort().join(',') !== 'enabled,publicOrigin,schema,upstreamOrigin'
      || config.schema !== 1 || typeof config.enabled !== 'boolean') invalid();
  if (!config.enabled) {
    if (config.publicOrigin !== null || config.upstreamOrigin !== null) invalid();
    return Object.freeze({ state: 'DISABLED', publicOrigin: null, upstreamOrigin: null, canForward: false });
  }
  const publicOrigin = exactOrigin(config.publicOrigin);
  const upstreamOrigin = exactOrigin(config.upstreamOrigin);
  if (!new URL(publicOrigin).hostname.endsWith('.ru') || publicOrigin === upstreamOrigin) invalid();
  // Even complete configuration is not permission to activate an unverified ingress.
  return Object.freeze({ state: 'CONFIGURED_NOT_ADMITTED', publicOrigin, upstreamOrigin, canForward: false });
}
