import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import ts from 'typescript';
import {Miniflare} from 'miniflare';

const encode = source => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022}}).outputText).toString('base64');
const configURL = encode(await readFile('db/community/config.ts', 'utf8'));
const protocolURL = encode((await readFile('db/community/protocol.ts', 'utf8')).replace("from './config'", `from '${configURL}'`));
const inboxURL = encode((await readFile('db/community/inbox.ts', 'utf8')).replace("from './protocol'", `from '${protocolURL}'`));
const webhookURL = encode((await readFile('db/community/webhook.ts', 'utf8')).replace("from './config'", `from '${configURL}'`).replace("from './protocol'", `from '${protocolURL}'`).replace("from './inbox'", `from '${inboxURL}'`));
const configModule = await import(configURL), protocol = await import(protocolURL), inbox = await import(inboxURL), webhook = await import(webhookURL);
const bindings = {NEXUS_COMMUNITY_ENABLED: 'true', TELEGRAM_BOT_TOKEN: '123456789:isolated_mock_token_never_sent', TELEGRAM_WEBHOOK_SECRET: 'isolated_mock_webhook_secret_12345678', TELEGRAM_NEWS_CHAT_ID: '-1001234567890', TELEGRAM_SUPPORT_GROUP_ID: '-1009876543210'};
const botId = bindings.TELEGRAM_BOT_TOKEN.split(':')[0];
const payload = (updateId, actor = 123) => ({update_id: updateId, message: {message_id: updateId + 1, date: 1700000000, from: {id: actor, is_bot: false, username: 'not-an-identity', first_name: 'Not retained'}, chat: {id: actor, type: 'private'}, text: 'Help with launcher'}});
const request = (body, secret = bindings.TELEGRAM_WEBHOOK_SECRET, options = {}) => new Request('https://nexus.invalid/api/v1/community/telegram/webhook', {method: 'POST', headers: {'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret, ...options.headers}, body: typeof body === 'string' ? body : JSON.stringify(body)});

test('Community ingress: real isolated D1, bounded inputs, durable duplicates and fenced recovery', async t => {
  const mf = new Miniflare({modules: true, d1Databases: ['DB'], script: 'export default {fetch(){return new Response("isolated")}}'});
  try {
    const DB = await mf.getD1Database('DB');
    await DB.prepare('CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT NOT NULL)').run();
    await DB.prepare("INSERT INTO users VALUES('existing','unchanged@example.invalid')").run();
    for (const sql of (await readFile('drizzle/0020_community_telegram_inbox.sql', 'utf8')).replace(/--[^\n]*/g, '').split(';').filter(s => s.trim())) await DB.prepare(sql).run();
    const send = (body, options = bindings) => webhook.telegramWebhook(request(body), DB, options);

    await t.test('disabled or incomplete configuration fails closed before persistence', async () => {
      assert.equal((await send(payload(1), {})).status, 503);
      assert.equal((await send(payload(1), {...bindings, NEXUS_COMMUNITY_ENABLED: 'false'})).status, 503);
      assert.equal((await send(payload(1), {...bindings, TELEGRAM_SUPPORT_GROUP_ID: bindings.TELEGRAM_NEWS_CHAT_ID})).status, 503);
      assert.equal((await DB.prepare('SELECT count(*) n FROM community_telegram_inbox').first()).n, 0);
    });
    await t.test('secret is checked before parsing and errors contain no credential or private payload', async () => {
      const res = await webhook.telegramWebhook(request('not json', 'incorrect'), DB, bindings);
      assert.equal(res.status, 401); assert.deepEqual(await res.json(), {code: 'UNAUTHORIZED'});
      assert.equal(await configModule.webhookSecretMatches(bindings.TELEGRAM_WEBHOOK_SECRET, bindings.TELEGRAM_WEBHOOK_SECRET), true);
      assert.equal(await configModule.webhookSecretMatches(bindings.TELEGRAM_WEBHOOK_SECRET, bindings.TELEGRAM_WEBHOOK_SECRET.slice(1)), false);
    });
    await t.test('invalid JSON, IDs, oversized UTF-8 callbacks and wrong content types are rejected', async () => {
      assert.equal((await send('{')).status, 400);
      for (const update_id of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, '3']) assert.equal((await send({...payload(3), update_id})).status, 400);
      assert.equal((await webhook.telegramWebhook(request(payload(3), undefined, {headers: {'content-type': 'text/plain'}}), DB, bindings)).status, 415);
      const callback = {update_id: 3, callback_query: {id: 'cb', from: {id: 123, is_bot: false}, data: 'я'.repeat(33), message: {message_id: 10, chat: {id: 123, type: 'private'}}}};
      assert.equal((await send(callback)).status, 400);
    });
    await t.test('body bytes are bounded with and without Content-Length', async () => {
      assert.equal((await send(' '.repeat(protocol.MAX_WEBHOOK_BYTES + 1))).status, 413);
      assert.equal((await webhook.telegramWebhook(request(payload(3), undefined, {headers: {'content-length': String(protocol.MAX_WEBHOOK_BYTES + 1)}}), DB, bindings)).status, 413);
    });
    await t.test('HTTP success only follows the D1 write, not external delivery', async () => {
      assert.equal((await send(payload(10))).status, 200);
      const row = await DB.prepare('SELECT * FROM community_telegram_inbox WHERE update_id=10').first();
      assert.equal(row.state, 'pending'); assert.equal(row.actor_id, '123'); assert.equal(row.attempts, 0);
      assert.doesNotMatch(row.payload_json, /username|first_name|not-an-identity/);
    });
    await t.test('concurrent redelivery creates exactly one unchanged event', async () => {
      const responses = await Promise.all(Array.from({length: 8}, () => send(payload(11))));
      assert.ok(responses.every(response => response.status === 200));
      assert.equal((await DB.prepare('SELECT count(*) n FROM community_telegram_inbox WHERE update_id=11').first()).n, 1);
      await send({...payload(11), message: {...payload(11).message, text: 'must not overwrite'}});
      assert.match((await DB.prepare('SELECT payload_json FROM community_telegram_inbox WHERE update_id=11').first()).payload_json, /Help with launcher/);
    });
    await t.test('database outage returns retryable status without leaking exception contents', async () => {
      const unavailable = {prepare(){throw Error(bindings.TELEGRAM_BOT_TOKEN + ' private SQL')}};
      const res = await webhook.telegramWebhook(request(payload(12)), unavailable, bindings);
      assert.equal(res.status, 503); assert.deepEqual(await res.json(), {code: 'COMMUNITY_STORAGE_UNAVAILABLE'});
    });
    await t.test('channel, unrelated group, bot and edited updates retain only replay tombstones', async () => {
      const updates = [
        {...payload(20), message: {...payload(20).message, chat: {id: -1005555555555, type: 'supergroup'}}},
        {...payload(21), message: {...payload(21).message, from: {id: 123, is_bot: true}}},
        {update_id: 22, edited_message: payload(22).message},
        {update_id: 23, channel_post: payload(23).message},
      ];
      for (const update of updates) {assert.equal((await send(update)).status, 200); const row = await DB.prepare('SELECT * FROM community_telegram_inbox WHERE update_id=?').bind(update.update_id).first(); assert.equal(row.state, 'ignored'); assert.equal(row.payload_json, null); assert.equal(row.actor_id, null);}
    });
    await t.test('configured support-group callbacks are durable data, not authorization', async () => {
      const event = {update_id: 24, callback_query: {id: 'cb24', from: {id: 777, is_bot: false, username: 'admin'}, data: 'publish:forged', message: {message_id: 7, chat: {id: Number(bindings.TELEGRAM_SUPPORT_GROUP_ID), type: 'supergroup'}, text: 'private old contents'}}};
      assert.equal((await send(event)).status, 200);
      const row = await DB.prepare('SELECT * FROM community_telegram_inbox WHERE update_id=24').first();
      assert.equal(row.state, 'pending'); assert.equal(row.actor_id, '777'); assert.doesNotMatch(row.payload_json, /username|admin|private old contents/);
      assert.equal((await DB.prepare("SELECT count(*) n FROM sqlite_master WHERE name IN ('community_news','community_tickets')").first()).n, 0);
    });
    await t.test('private document/contact data is not retained or fetched', async () => {
      await send({...payload(25), message: {...payload(25).message, document: {file_id: 'secret-document', file_name: 'private'}, contact: {phone_number: 'private-phone'}}});
      const row = await DB.prepare('SELECT payload_json FROM community_telegram_inbox WHERE update_id=25').first();
      assert.match(row.payload_json, /unsupported_attachment/); assert.doesNotMatch(row.payload_json, /secret-document|private-phone/);
    });
    await t.test('atomic leases have distinct owners and expired owners cannot commit', async () => {
      const now = Date.now() + 1000;
      const [a, b] = await Promise.all([inbox.claimUpdate(DB, botId, now), inbox.claimUpdate(DB, botId, now)]);
      assert.ok(a && b); assert.notEqual(a.update_id, b.update_id); assert.notEqual(a.lease_token, b.lease_token);
      assert.equal(await inbox.finishUpdate(DB, botId, a.update_id, 'forged-token', now), false);
      assert.equal(await inbox.finishUpdate(DB, botId, a.update_id, a.lease_token, now + 61000), false);
      const reclaim = await inbox.claimUpdate(DB, botId, now + 61000);
      assert.equal(reclaim.update_id, a.update_id); assert.notEqual(reclaim.lease_token, a.lease_token);
      assert.equal(await inbox.finishUpdate(DB, botId, a.update_id, a.lease_token, now + 61001), false);
      assert.equal(await inbox.finishUpdate(DB, botId, reclaim.update_id, reclaim.lease_token, now + 61001), true);
      assert.equal(await inbox.finishUpdate(DB, botId, b.update_id, b.lease_token, now + 1), true);
    });
    await t.test('retry is fenced and backoff does not lose the original event', async () => {
      const now = Date.now() + 2000, row = await inbox.claimUpdate(DB, botId, now);
      assert.ok(row); assert.equal(await inbox.retryUpdate(DB, botId, row.update_id, 'wrong', now), false);
      assert.equal(await inbox.retryUpdate(DB, botId, row.update_id, row.lease_token, now), true);
      const stored = await DB.prepare('SELECT * FROM community_telegram_inbox WHERE update_id=?').bind(row.update_id).first();
      assert.equal(stored.state, 'pending'); assert.ok(stored.available_at > now); assert.equal(stored.payload_json, row.payload_json); assert.equal(stored.error_code, 'PROCESSING_FAILED');
    });
    await t.test('retention removes processed private payloads without deleting replay IDs or pending messages', async () => {
      await inbox.pruneProcessedPayloads(DB, Date.now() + 31 * 86400000);
      assert.equal((await DB.prepare('SELECT payload_json FROM community_telegram_inbox WHERE update_id=10').first()).payload_json, null);
      assert.ok((await DB.prepare('SELECT payload_json FROM community_telegram_inbox WHERE update_id=25').first()).payload_json);
      await send(payload(10)); assert.equal((await DB.prepare('SELECT state FROM community_telegram_inbox WHERE update_id=10').first()).state, 'processed');
      assert.deepEqual(await DB.prepare('SELECT * FROM users').first(), {id: 'existing', email: 'unchanged@example.invalid'});
    });
    await t.test('actual route delegates to the same ingress and defaults to disabled', async () => {
      globalThis.communityFixtureEnv = {DB};
      try {
        const source = (await readFile('app/api/v1/community/telegram/webhook/route.ts', 'utf8')).replace("import {env} from 'cloudflare:workers';", 'const env=globalThis.communityFixtureEnv;').replace("from '../../../../../../db/community/webhook'", `from '${webhookURL}'`);
        const route = await import(encode(source));
        assert.equal((await route.POST(request(payload(50)))).status, 503);
        Object.assign(globalThis.communityFixtureEnv, bindings);
        assert.equal((await route.POST(request(payload(50)))).status, 200);
      } finally { delete globalThis.communityFixtureEnv; }
    });
    await t.test('update IDs are scoped to the bot and another bot cannot claim its events', async () => {
      const other = {...bindings, TELEGRAM_BOT_TOKEN: '987654321:isolated_mock_token_never_sent'};
      assert.equal((await send(payload(11), other)).status, 200);
      assert.equal((await DB.prepare('SELECT count(*) n FROM community_telegram_inbox WHERE update_id=11').first()).n, 2);
      const row = await inbox.claimUpdate(DB, '987654321', Date.now()+1000);
      assert.equal(row.bot_id, '987654321');
      assert.equal(await inbox.finishUpdate(DB, botId, row.update_id, row.lease_token, Date.now()+1001), false);
    });
  } finally { await mf.dispose(); }
});

test('Telegram server configuration and credentials are absent from the production client bundle', async () => {
  const files = await readdir('dist/client', {recursive: true});
  for (const file of files.filter(file => file.endsWith('.js'))) {
    const source = await readFile('dist/client/' + file, 'utf8');
    assert.doesNotMatch(source, /TELEGRAM_BOT_TOKEN|TELEGRAM_WEBHOOK_SECRET|isolated_mock_token_never_sent|isolated_mock_webhook_secret/);
  }
});
