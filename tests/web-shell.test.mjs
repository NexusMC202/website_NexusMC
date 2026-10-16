import test from 'node:test';
import assert from 'node:assert/strict';

const base = process.env.NEXUS_WEB_TEST_URL;
test('shell foundation routes render real destinations without private catalogue data', { skip: !base }, async () => {
  for (const path of ['/discover', '/community', '/creator', '/projects']) {
    const response = await fetch(new URL(path, base));
    assert.equal(response.status, 200, path);
    const html = await response.text();
    assert.match(html, /nx-shell/);
    assert.match(html, /nx-content/);
    assert.match(html, /Основная навигация/);
    assert.match(html, /<title>[^<]+NEXUS/);
    assert.doesNotMatch(html, /password_hash|token_hash|Resend_API_KEY/);
    for (const route of ['/discover','/community','/creator','/projects']) assert.ok(html.includes(`href="${route}"`), `${path}: ${route}`);
  }
});
