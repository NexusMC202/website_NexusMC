/** Server-only configuration. Never import from a client boundary. */
export type CommunityConfig = {
  enabled: boolean;
  botToken: string;
  webhookSecret: string;
  newsChatId: string;
  supportGroupId: string;
};

export function communityConfig(bindings: unknown): CommunityConfig {
  const values = bindings && typeof bindings === 'object' ? bindings : {};
  const read = (key: string): string => {
    const value = Reflect.get(values, key);
    return typeof value === 'string' ? value : '';
  };
  return {
    enabled: read('NEXUS_COMMUNITY_ENABLED') === 'true',
    botToken: read('TELEGRAM_BOT_TOKEN'),
    webhookSecret: read('TELEGRAM_WEBHOOK_SECRET'),
    newsChatId: read('TELEGRAM_NEWS_CHAT_ID'),
    supportGroupId: read('TELEGRAM_SUPPORT_GROUP_ID'),
  };
}

export function validCommunityConfig(config: CommunityConfig): boolean {
  return /^\d{5,20}:[A-Za-z0-9_-]{20,120}$/.test(config.botToken)
    && /^[A-Za-z0-9_-]{32,256}$/.test(config.webhookSecret)
    && /^-100\d{6,16}$/.test(config.newsChatId)
    && /^-100\d{6,16}$/.test(config.supportGroupId)
    && config.newsChatId !== config.supportGroupId;
}

/** Equal-length SHA-256 comparisons avoid prefix/length-dependent secret loops. */
export async function webhookSecretMatches(expected: string, supplied: string): Promise<boolean> {
  if (!supplied || supplied.length > 256 || !expected) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
    crypto.subtle.digest('SHA-256', encoder.encode(supplied)),
  ]);
  const left = new Uint8Array(a), right = new Uint8Array(b);
  let different = 0;
  for (let i = 0; i < 32; i++) different |= left[i] ^ right[i];
  return different === 0;
}
