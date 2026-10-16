import {communityConfig, validCommunityConfig, webhookSecretMatches} from './config';
import {IngressError, normalizeUpdate, readWebhookBody} from './protocol';
import {receiveUpdate} from './inbox';

const response = (body: unknown, status: number) => Response.json(body, {status, headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'}});

/** Ingress only. No external sends or privileged business actions happen in stage B. */
export async function telegramWebhook(request: Request, db: D1Database, bindings: unknown): Promise<Response> {
  if (request.method !== 'POST') return response({code: 'METHOD_NOT_ALLOWED'}, 405);
  const config = communityConfig(bindings);
  if (!config.enabled || !validCommunityConfig(config)) return response({code: 'COMMUNITY_UNAVAILABLE'}, 503);
  if (!await webhookSecretMatches(config.webhookSecret, request.headers.get('X-Telegram-Bot-Api-Secret-Token') ?? '')) return response({code: 'UNAUTHORIZED'}, 401);
  try {
    const update = normalizeUpdate(await readWebhookBody(request), config);
    await receiveUpdate(db, update);
    return response({ok: true}, 200);
  } catch (error) {
    if (error instanceof IngressError) return response({code: error.code}, error.status);
    // Do not echo database errors, request bodies, headers or secrets into logs/responses.
    return response({code: 'COMMUNITY_STORAGE_UNAVAILABLE'}, 503);
  }
}
