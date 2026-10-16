import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

async function load(path) {
  const result = await build({ entryPoints: [path], bundle: true, write: false, format: 'esm', platform: 'node' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
}
const { evaluate, ROLE_RANK } = await load('db/rbac/evaluator.ts');
const { unapprovedStoreOperation } = await load('db/rbac/storePolicyGate.ts');
const base = { permission: 'ticket.read.own', role: 'User', accountId: 'a', accountActive: true,
  sessionExpiresAt: 200, project: 'NEXUS', resourceProject: 'NEXUS', ownerId: 'a', explicitDeny: false, now: 100 };

test('own ticket read; foreign ownership and security domains denied', () => {
  assert.equal(evaluate(base).allowed, true);
  assert.equal(evaluate({ ...base, ownerId: 'b' }).allowed, false);
  assert.equal(evaluate({ ...base, resourceProject: 'Gearmorph' }).allowed, false);
  assert.equal(evaluate({ ...base, project: 'Unknown', resourceProject: 'Unknown' }).allowed, false);
});
test('expired, invalid or inactive sessions and explicit denies fail closed', () => {
  for (const delta of [{ sessionExpiresAt: 100 }, { sessionExpiresAt: NaN }, { now: NaN },
    { accountActive: false }, { accountId: '' }, { explicitDeny: true }, { explicitDeny: undefined }]) {
    assert.equal(evaluate({ ...base, ...delta }).allowed, false);
  }
});
test('unknown IDs, disabled Helper, and every privileged role cannot bypass unimplemented policy', () => {
  assert.equal(evaluate({ ...base, permission: 'store.product.create' }).reason, 'UNKNOWN_PERMISSION');
  assert.equal(evaluate({ ...base, role: 'SuperAdmin' }).reason, 'UNKNOWN_ROLE');
  assert.equal(evaluate({ ...base, role: 'Helper' }).reason, 'ROLE_DISABLED');
  for (const role of Object.keys(ROLE_RANK)) {
    assert.equal(evaluate({ ...base, role, permission: 'role.assign' }).allowed, false);
  }
});
test('store gate rejects all existing methods and forged admin headers with no cache', async () => {
  for (const method of ['GET', 'POST', 'PATCH', 'DELETE']) {
    const response = unapprovedStoreOperation(new Request('https://fixture.invalid/api/admin/store/products',
      { method, headers: { 'x-role': 'Owner', 'x-is-admin': '1' } }));
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { error: 'RBAC_POLICY_UNAPPROVED' });
  }
});
test('actual route modules execute policy gate before any auth/database/store code', async () => {
  // External functions throw if the gate permits execution to reach them.
  for (const kind of ['products', 'entitlements']) {
    const result = await build({ entryPoints: [`app/api/admin/store/${kind}/route.ts`], bundle: true,
      write: false, format: 'esm', platform: 'node', plugins: [{ name: 'offline-boundary', setup(b) {
        b.onResolve({ filter: /^cloudflare:workers$|db\/auth$|db\/store$/ }, args => ({ path: args.path, namespace: 'blocked' }));
        b.onLoad({ filter: /.*/, namespace: 'blocked' }, () => ({ contents:
          'export const env = { get DB() { throw Error("DB touched"); } }; export function authenticatedUser(){throw Error("auth touched")} export const ensureAuthTables=authenticatedUser, audit=authenticatedUser, isAdmin=authenticatedUser, rateLimit=authenticatedUser, grantProduct=authenticatedUser;' }));
      }}] });
    const route = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
    for (const method of kind === 'products' ? ['GET', 'POST', 'PATCH'] : ['POST', 'DELETE']) {
      assert.equal((await route[method](new Request('https://fixture.invalid/', { method }))).status, 403);
    }
  }
});
