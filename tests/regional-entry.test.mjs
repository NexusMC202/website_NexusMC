import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile('db/regionalEntry.ts', 'utf8');
const ast = ts.createSourceFile('regionalEntry.ts', source, ts.ScriptTarget.Latest, true);
// Pure admission module: no imports, executable network adapter or runtime application dependency.
assert.equal(ast.statements.some(ts.isImportDeclaration), false);
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const { regionalEntryPlan } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const off = { schema: 1, enabled: false, publicOrigin: null, upstreamOrigin: null };
const configured = { schema: 1, enabled: true, publicOrigin: 'https://synthetic-nexus.ru', upstreamOrigin: 'https://upstream.example.invalid' };

test('shipped configuration is disabled with no presumed domain or upstream', async () => {
  assert.deepEqual(JSON.parse(await readFile('regional-entry.example.json', 'utf8')), off);
  assert.deepEqual(regionalEntryPlan(off), { state: 'DISABLED', publicOrigin: null, upstreamOrigin: null, canForward: false });
});

test('complete configuration cannot admit traffic and is immutable', () => {
  const result = regionalEntryPlan(configured);
  assert.equal(result.state, 'CONFIGURED_NOT_ADMITTED');
  assert.equal(result.canForward, false);
  assert.ok(Object.isFrozen(result));
  assert.throws(() => { result.canForward = true; });
});

test('malformed and extra fields cannot enable forwarding', () => {
  for (const value of [null, undefined, [], 1, 'true', {}, { ...off, schema: 2 },
    { ...off, enabled: 'false' }, { ...off, enabled: 1 }, { ...off, canForward: true },
    { ...off, policyApproved: true }, { ...off, publicOrigin: configured.publicOrigin },
    { ...configured, approved: true }, { ...configured, executor() {} }]) {
    assert.throws(() => regionalEntryPlan(value), /REGIONAL_ENTRY_INVALID_CONFIGURATION/);
  }
});

test('origins reject credentials, paths, ports, ambiguous syntax and IP literals', () => {
  const bad = ['http://synthetic-nexus.ru', 'https://synthetic-nexus.ru/',
    'https://synthetic-nexus.ru:443', 'https://synthetic-nexus.ru:444',
    'https://user:password@synthetic-nexus.ru', 'https://synthetic-nexus.ru?x=1',
    'https://synthetic-nexus.ru#x', 'https://synthetic-nexus.ru/path',
    'https://SYNTHETIC-NEXUS.ru', ' https://synthetic-nexus.ru',
    'https://synthetic-nexus.ru\n', 'https://127.0.0.1', 'https://[::1]',
    'https://localhost', 'https://bad..ru', 'https://-bad.ru',
    'https://synthetic-nexus.ru.evil.invalid', 'https://synthetic-nexus.ru\\@evil.invalid'];
  for (const publicOrigin of bad) assert.throws(() => regionalEntryPlan({ ...configured, publicOrigin }));
  for (const upstreamOrigin of bad.filter(value => !value.includes('.ru.evil.'))) {
    assert.throws(() => regionalEntryPlan({ ...configured, upstreamOrigin }));
  }
  assert.throws(() => regionalEntryPlan({ ...configured, upstreamOrigin: configured.publicOrigin }));
});

test('configuration never invokes callback/provider/executor or transport', () => {
  let calls = 0;
  const spy = () => { calls++; throw Error('FORBIDDEN'); };
  const previous = globalThis.fetch;
  globalThis.fetch = spy;
  try {
    for (const field of ['callback', 'provider', 'executor']) {
      assert.throws(() => regionalEntryPlan({ ...configured, [field]: spy }));
    }
    assert.equal(regionalEntryPlan(configured).canForward, false);
    assert.equal(regionalEntryPlan(off).canForward, false);
    assert.equal(calls, 0);
  } finally { globalThis.fetch = previous; }
});
