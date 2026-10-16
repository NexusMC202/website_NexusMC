import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const envelope = JSON.parse(await readFile('app/launcher-release.json', 'utf8'));
const source = (await readFile('app/api/launcher/update/route.ts', 'utf8'))
  .replace('import releaseEnvelope from "../../../launcher-release.json";', `const releaseEnvelope=${JSON.stringify(envelope)};`);
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { GET } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

test('0.9.23 is directed to the one-time manual 0.9.24 installation', async () => {
  const result = await (await GET(new Request('https://example.test/api/launcher/update?platform=windows', {
    headers: { 'User-Agent': 'NEXUS-Launcher/0.9.23' },
  }))).json();
  assert.equal(result.available, false);
  assert.equal(result.version, '0.9.24');
  assert.equal(result.manualUpdateRequired, true);
});

test('0.9.24 endpoint serves the signed enabled production envelope', async () => {
  const result = await (await GET(new Request('https://example.test/api/launcher/update?platform=windows', {
    headers: { 'User-Agent': 'NEXUS-Launcher/0.9.24' },
  }))).json();
  assert.equal(result.schema, 2);
  assert.equal(result.release.version, '0.9.24');
  assert.equal(result.release.available, true);
  assert.equal(result.release.sha256, '808f97f69b426e6af1141498b8fd14556d1082aa0d3ae65ab702bb3206422c87');
  assert.ok(result.signature);
});

test('download page offers 0.9.24 Setup and portable ZIP with migration notice', async () => {
  const page = await readFile('app/download/page.tsx', 'utf8');
  assert.match(page, /NexusSetup-0\.9\.24\.exe/);
  assert.match(page, /NEXUS-Launcher-v0\.9\.24\.zip/);
  assert.match(envelope.release.migration, /необходимо установить вручную один раз/);
  assert.doesNotMatch(page, /NexusLauncher-0\.9\.23\.exe/);
});

test('prepared metadata contains no test release or non-production URL', async () => {
  const text = JSON.stringify(envelope);
  const identity = JSON.parse(await readFile('../launcher/assets/release.json', 'utf8'));
  assert.equal(envelope.release.version, identity.version);
  assert.equal(envelope.release.available, true);
  assert.doesNotMatch(text, /0\.9\.25|localhost|staging|candidate/i);
  for (const url of [envelope.release.url, envelope.release.zip.url, envelope.release.installer.url]) {
    assert.match(url, /^https:\/\/nexusmc\.flux-productions\.com\/api\/launcher\/download\//);
  }
});
