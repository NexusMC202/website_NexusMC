import type {CommunityConfig} from './config';

export const MAX_WEBHOOK_BYTES = 64 * 1024;
export class IngressError extends Error {
  constructor(public code: string, public status: number) { super(code); }
}
type JsonObject = Record<string, unknown>;
const object = (value: unknown): JsonObject | null => value && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : null;
const id = (value: unknown, positive = false): string | null => typeof value === 'number' && Number.isSafeInteger(value) && (positive ? value > 0 : value !== 0) ? String(value) : null;
const text = (value: unknown, max: number): string | null => typeof value === 'string' && value.length <= max ? value : null;

export type StoredUpdate = {
  botId: string;
  updateId: number;
  kind: 'message' | 'callback_query' | 'ignored';
  actorId: string | null;
  chatId: string | null;
  payload: string | null;
};

function message(value: unknown, config: CommunityConfig): JsonObject | null {
  const source = object(value), from = object(source?.from), chat = object(source?.chat);
  const actor = id(from?.id, true), chatId = id(chat?.id), messageId = id(source?.message_id, true);
  if (!source || !from || !chat || !actor || !chatId || !messageId || typeof from.is_bot !== 'boolean') throw new IngressError('INVALID_UPDATE', 400);
  if (from.is_bot) return null;
  // Other groups/channel posts never enter private support storage.
  if (!(chat.type === 'private' && chatId === actor) && !((chat.type === 'group' || chat.type === 'supergroup') && chatId === config.supportGroupId)) return null;
  if (typeof source.date !== 'number' || !Number.isSafeInteger(source.date) || source.date < 0) throw new IngressError('INVALID_UPDATE', 400);
  const result: JsonObject = {message_id: Number(messageId), date: source.date, from: {id: Number(actor), is_bot: false}, chat: {id: Number(chatId), type: chat.type}};
  for (const key of ['text', 'caption']) {
    if (source[key] === undefined) continue;
    const value = text(source[key], key === 'text' ? 4096 : 1024);
    if (value === null) throw new IngressError('INVALID_UPDATE', 400);
    result[key] = value;
  }
  const language = text(from.language_code, 16);
  if (language) (result.from as JsonObject).language_code = language;
  const reply = object(source.reply_to_message);
  if (reply) {
    const replyId = id(reply.message_id, true);
    if (!replyId) throw new IngressError('INVALID_UPDATE', 400);
    result.reply_to_message = {message_id: Number(replyId)};
  }
  if (source.photo !== undefined) {
    if (!Array.isArray(source.photo) || source.photo.length > 16) throw new IngressError('INVALID_UPDATE', 400);
    result.photo = source.photo.map(value => {
      const photo = object(value), fileId = text(photo?.file_id, 512);
      if (!fileId || !/^[A-Za-z0-9_-]+$/.test(fileId) || !id(photo?.width, true) || !id(photo?.height, true)) throw new IngressError('INVALID_UPDATE', 400);
      if (photo?.file_size !== undefined && (!Number.isSafeInteger(photo.file_size) || Number(photo.file_size) < 0)) throw new IngressError('INVALID_UPDATE', 400);
      return {file_id: fileId, width: photo!.width, height: photo!.height, ...(photo?.file_size === undefined ? {} : {file_size: photo.file_size})};
    });
  }
  // Retain an unsupported-type marker, not document/contact/location contents.
  if (['document', 'video', 'voice', 'audio', 'sticker', 'contact', 'location'].some(key => source[key] !== undefined)) result.unsupported_attachment = true;
  return result;
}

export function normalizeUpdate(value: unknown, config: CommunityConfig): StoredUpdate {
  const source = object(value);
  if (!source || !Number.isSafeInteger(source.update_id) || Number(source.update_id) < 0) throw new IngressError('INVALID_UPDATE', 400);
  const updateId = Number(source.update_id), botId = config.botToken.split(':')[0];
  const ignored: StoredUpdate = {botId, updateId, kind: 'ignored', actorId: null, chatId: null, payload: null};
  if (source.message !== undefined && source.callback_query !== undefined) throw new IngressError('INVALID_UPDATE', 400);
  if (source.message !== undefined) {
    const item = message(source.message, config);
    if (!item) return ignored;
    return {botId, updateId, kind: 'message', actorId: String((item.from as JsonObject).id), chatId: String((item.chat as JsonObject).id), payload: JSON.stringify({update_id: updateId, message: item})};
  }
  if (source.callback_query !== undefined) {
    const callback = object(source.callback_query), from = object(callback?.from);
    const actor = id(from?.id, true), callbackId = text(callback?.id, 256), data = text(callback?.data, 64);
    if (!actor || !callbackId || !data || new TextEncoder().encode(data).length > 64 || typeof from?.is_bot !== 'boolean') throw new IngressError('INVALID_UPDATE', 400);
    if (from.is_bot) return ignored;
    const rawMessage = object(callback?.message), chat = object(rawMessage?.chat);
    const chatId = id(chat?.id), messageId = id(rawMessage?.message_id, true);
    if (!chatId || !messageId) return ignored; // Inline/inaccessible callbacks have no supported destination.
    if (!(chat?.type === 'private' && chatId === actor) && !((chat?.type === 'group' || chat?.type === 'supergroup') && chatId === config.supportGroupId)) return ignored;
    return {botId, updateId, kind: 'callback_query', actorId: actor, chatId, payload: JSON.stringify({update_id: updateId, callback_query: {id: callbackId, from: {id: Number(actor), is_bot: false}, data, message: {message_id: Number(messageId), chat: {id: Number(chatId), type: chat?.type}}}})};
  }
  // Edited messages/channel posts are not business actions. Keep only a deduplication tombstone.
  return ignored;
}

/** Limits bytes even without Content-Length; no unbounded request.json(). */
export async function readWebhookBody(request: Request): Promise<unknown> {
  const contentType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') throw new IngressError('JSON_REQUIRED', 415);
  const declared = request.headers.get('content-length');
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > MAX_WEBHOOK_BYTES)) throw new IngressError('PAYLOAD_TOO_LARGE', 413);
  if (!request.body) throw new IngressError('INVALID_UPDATE', 400);
  const reader = request.body.getReader(), chunks: Uint8Array[] = [];
  let bytes = 0;
  let timedOut = false;
  const timeout = setTimeout(() => { timedOut = true; void reader.cancel().catch(() => {}); }, 5000);
  let ended = false;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (timedOut) throw new IngressError('REQUEST_TIMEOUT', 408);
      if (done) { ended = true; break; }
      bytes += value.byteLength;
      if (bytes > MAX_WEBHOOK_BYTES) throw new IngressError('PAYLOAD_TOO_LARGE', 413);
      chunks.push(value);
    }
    const all = new Uint8Array(bytes);
    let offset = 0;
    for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.length; }
    try { return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(all)); }
    catch { throw new IngressError('INVALID_JSON', 400); }
  } finally {
    clearTimeout(timeout);
    if (!ended) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
