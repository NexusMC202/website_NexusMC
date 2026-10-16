import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { test } from 'node:test';
import { ESLint } from 'eslint';

// Actual repository config, no overrideConfig or fake rule. Strings are only linted.
const root = fileURLToPath(new URL('../', import.meta.url));
const eslint = new ESLint({ cwd: root });
const boundaryRules = new Set(['no-restricted-imports', 'no-restricted-syntax']);
async function diagnostics(source, relativePath) {
  const [result] = await eslint.lintText(source, { filePath: path.join(root, relativePath) });
  assert.equal(result.fatalErrorCount, 0, 'Synthetic source must parse, not fail as a false boundary result');
  return result.messages.filter(message => boundaryRules.has(message.ruleId));
}

test('actual 29-test consumer remains allowlisted without evaluating its imports', async () => {
  const source = await readFile(path.join(root, 'tests/hosting-prototype.test.mjs'), 'utf8');
  assert.deepEqual(await diagnostics(source, 'tests/hosting-prototype.test.mjs'), []);
});

test('application, Worker, db/helpers and test-like paths reject known static imports/reexports', async () => {
  const paths = ['app/api/_offline_probe/route.ts', 'app/component.tsx', 'worker/boundary.spec.ts',
    'db/helpers/boundary.test.ts', 'control-plane/boundary.spec.ts',
    'app/hosting-prototype.test.mjs', 'tests/helpers/boundary.mjs'];
  const modules = ['../../db/hosting-prototype.ts', '../db/hosting-prototype',
    '@/db/hosting-prototype.ts', '@/db/hosting-prototype', './hosting-prototype.js',
    '../../db/hosting-prototype.ts?fixture'];
  const forms = specifier => [
    `import { createOfflineHostingScenario } from '${specifier}'; void createOfflineHostingScenario;`,
    `import { createOfflineHostingScenario as makeFixture } from '${specifier}'; void makeFixture;`,
    `import * as fixtures from '${specifier}'; void fixtures;`,
    `import '${specifier}';`,
    `export { createOfflineHostingScenario as fixture } from '${specifier}';`,
    `export * from '${specifier}';`,
    `export * as fixtureNamespace from '${specifier}';`,
  ];
  let cases = 0;
  for (const file of paths) for (const specifier of modules) for (const source of forms(specifier)) {
    const messages = await diagnostics(source, file);
    assert.ok(messages.some(message => message.ruleId === 'no-restricted-imports'), `${file}: ${specifier}`);
    cases++;
  }
  assert.equal(cases, 294);
});

test('target test exception is exact; no named, aliased or namespace restriction there', async () => {
  for (const specifier of ['../db/hosting-prototype.ts', '@/db/hosting-prototype']) {
    assert.deepEqual(await diagnostics(`import * as fixture from '${specifier}'; void fixture;`,
      'tests/hosting-prototype.test.mjs'), []);
  }
});

test('TypeScript type imports and import-equals cannot bridge the static module ban', async () => {
  for (const source of [
    "import type { OfflineHostingScenario } from '@/db/hosting-prototype'; export type Probe = OfflineHostingScenario;",
    "import fixture = require('../db/hosting-prototype.ts'); void fixture;",
  ]) {
    assert.ok((await diagnostics(source, 'db/helpers/type-probe.ts')).some(m => m.ruleId === 'no-restricted-imports'));
  }
});

test('literal dynamic import, require and module.require detected without running strings', async () => {
  for (const file of ['app/api/_offline_probe/route.ts', 'worker/probe.ts', 'db/helpers/probe.ts']) {
    for (const specifier of ['../db/hosting-prototype.ts', '@/db/hosting-prototype']) {
      for (const source of [`void import('${specifier}');`, `void require('${specifier}');`, `void module.require('${specifier}');`]) {
        assert.ok((await diagnostics(source, file)).some(m => m.ruleId === 'no-restricted-syntax'));
      }
    }
  }
});

test('unrelated literal modules are not broadly blocked', async () => {
  const source = "import * as auth from '@/db/auth'; void auth; void import('@/db/auth'); void require('../db/auth');";
  assert.deepEqual(await diagnostics(source, 'db/helpers/unrelated.ts'), []);
});

test('computed destinations remain an explicit limitation, not a false protection claim', async () => {
  const source = "const target = '@/db/hosting-prototype'; void import(target); void require(target);";
  assert.deepEqual(await diagnostics(source, 'app/computed-probe.ts'), []);
});

test('synthetic sources are never executed by lintText', async () => {
  let executions = 0;
  Object.defineProperty(globalThis, '__hostingImportBoundaryCounter', {
    configurable: true, get() { executions++; return 0; },
  });
  try {
    const source = "globalThis.__hostingImportBoundaryCounter; import { createOfflineHostingScenario } from '@/db/hosting-prototype'; void createOfflineHostingScenario;";
    assert.ok((await diagnostics(source, 'app/api/_offline_probe/route.ts')).some(m => m.ruleId === 'no-restricted-imports'));
    assert.equal(executions, 0);
  } finally {
    delete globalThis.__hostingImportBoundaryCounter;
  }
});
