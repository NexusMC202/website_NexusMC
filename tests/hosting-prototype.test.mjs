

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createOfflineHostingScenario, createOfflineHostingPort } from '../db/hosting-prototype.ts';

const rows = () => ['A', 'B'].flatMap(tenant => ['NEXUS_OWNED', 'CUSTOMER_EXTERNAL'].map((model, i) => ({
  id: `${tenant}_${i}`, tenantId: `org_${tenant}`, model, generation: 1, revoked: false,
  name: 'same_display_name', providerId: 'same_provider_id', providerAccountId: 'same_external_account',
})));
const input = (tenant = 'A', id = 'A_0', model = 'NEXUS_OWNED', generation = 1) => ({
  subject: { id: `actor_${tenant}`, tenantId: `org_${tenant}` },
  resource: { id, model, generation, proofStatus: 'CONFIRMED', name: 'same_display_name', providerId: 'same_provider_id' },
  operation: 'start', operationKey: 'old_key',
  context: { subjectId: `actor_${tenant}`, tenantId: `org_${tenant}`, resourceId: id, generation, contractStatus: 'CONFIRMED' },
});
function scenario(tenant = 'A', resources = rows()) {
  const counts = { dispatch: 0, provider: 0, callback: 0 };
  const spies = Object.fromEntries(Object.keys(counts).map(key => [key, () => { counts[key]++; throw Error('effect attempted'); }]));
  const seed = { subject: { id: `actor_${tenant}`, tenantId: `org_${tenant}` }, resources, ...spies };
  const fixture = createOfflineHostingScenario(seed, spies);
  function refuse(request, reason) {
    for (const method of ['inspect', 'prepare', 'dispatch', 'reconcile']) {
      const result = fixture.port[method]({ ...request, executor: spies.dispatch, provider: spies.provider,
        callback: spies.callback, allowed: true, policyApproved: true }, spies.callback);
      assert.equal(result.allowed, false);
      assert.equal(result.effect, 'NONE');
      if (reason) assert.equal(result.reason, reason);
      assert.ok(Object.isFrozen(result));
      assert.deepEqual(counts, { dispatch: 0, provider: 0, callback: 0 });
    }
  }
  return { fixture, refuse, counts, seed };
}

test('A/B and both models: matching preparation remains denied with zero spies', () => {
  for (const tenant of ['A', 'B']) for (const row of rows().filter(r => r.tenantId === `org_${tenant}`)) {
    scenario(tenant).refuse(input(tenant, row.id, row.model), 'POLICY_NOT_APPROVED');
  }
});
test('client tenant or even self-consistent forged subject/context cannot replace scenario binding', () => {
  const s = scenario();
  s.refuse({ ...input(), tenant_id: 'org_B' }, 'POLICY_NOT_APPROVED');
  s.refuse(input('B', 'A_0'), 'CONTEXT_MISMATCH');
  s.refuse({ ...input(), subject: { id: 'actor_A', tenantId: 'org_B' } }, 'CONTEXT_MISMATCH');
});
test('shared name/provider ID never admits foreign resource in either direction/model', () => {
  for (const tenant of ['A', 'B']) for (const r of rows().filter(r => r.tenantId !== `org_${tenant}`)) {
    scenario(tenant).refuse(input(tenant, r.id, r.model), 'CONTEXT_MISMATCH');
  }
  scenario().refuse(input('A', 'same_provider_id'), 'CONTEXT_MISMATCH');
});
test('model substitution cannot grant; fixed scenario model detects mismatch', () => {
  scenario().refuse(input('A', 'A_0', 'CUSTOMER_EXTERNAL'), 'MODEL_MISMATCH');
  scenario().refuse(input('A', 'A_1', 'NEXUS_OWNED'), 'MODEL_MISMATCH');
  scenario().refuse(input('A', 'A_0', 'invalid_model'), 'INVALID_RESOURCE');
});
test('missing/unknown/contradictory context and resource deny', () => {
  const s = scenario();
  for (const context of [undefined, null, [], 'UNKNOWN']) s.refuse({ ...input(), context }, 'MISSING_CONTEXT');
  s.refuse({ ...input(), context: { ...input().context, tenantId: 'org_B' } }, 'CONTEXT_MISMATCH');
  s.refuse(input('A', 'missing_resource'), 'CONTEXT_MISMATCH');
  s.refuse({ ...input(), operation: 'unknown_operation' }, 'UNSUPPORTED_OPERATION');
  s.refuse({ ...input(), context: { ...input().context, contractStatus: 'UNKNOWN' } }, 'CONTRACT_UNCONFIRMED');
  s.refuse({ ...input(), resource: { ...input().resource, proofStatus: 'UNKNOWN' } }, 'RESOURCE_UNCONFIRMED');
});
test('g1 request and self-consistent forgery cannot survive g2', () => {
  const s = scenario(); const stale = input();
  s.refuse(stale, 'POLICY_NOT_APPROVED');
  assert.equal(s.fixture.advanceFixtureGeneration('A_0', 2), true);
  s.refuse(stale, 'STALE_GENERATION');
  s.refuse(input('A', 'A_0', 'NEXUS_OWNED', 2), 'POLICY_NOT_APPROVED');
  for (const generation of [undefined, 0, -1, NaN, Infinity, 1.5]) {
    s.refuse({ ...input(), resource: { ...input().resource, generation },
      context: { ...input().context, generation } }, 'INVALID_RESOURCE');
  }
  s.refuse({ ...input('A', 'A_0', 'NEXUS_OWNED', 2), context: { ...input().context, generation: 1 } }, 'CONTEXT_MISMATCH');
});
test('revoke before inspection or after stale request formation; old/new keys never restore access', () => {
  for (const formedBefore of [false, true]) {
    const s = scenario(); const stale = formedBefore ? input() : null;
    assert.equal(s.fixture.revokeFixtureResource('A_0'), true);
    for (const operationKey of ['old_key', 'new_key']) s.refuse({ ...(stale ?? input()), operationKey }, 'ACCESS_REVOKED');
  }
});
test('malformed generation transitions do not re-enable revoked fixture', () => {
  const s = scenario(); s.fixture.revokeFixtureResource('A_0');
  assert.equal(s.fixture.advanceFixtureGeneration('A_0', 0), false);
  assert.equal(s.fixture.advanceFixtureGeneration('A_0', 2), true);
  s.refuse(input('A', 'A_0', 'NEXUS_OWNED', 2), 'ACCESS_REVOKED');
});
test('assumed lost response blocks same resource across keys and conflicting operations', () => {
  const s = scenario();
  assert.equal(s.fixture.markHypotheticalLoss('A_0', 1, 'old_key'), true);
  assert.deepEqual(s.counts, { dispatch: 0, provider: 0, callback: 0 });
  for (const operationKey of ['old_key', 'new_key']) for (const operation of ['start', 'stop', 'restart', 'console']) {
    s.refuse({ ...input(), operationKey, operation }, 'UNKNOWN_REQUIRES_RECONCILIATION');
  }
  s.refuse(input('A', 'A_1', 'CUSTOMER_EXTERNAL'), 'POLICY_NOT_APPROVED');
});
test('g2 cannot silently clear hypothetical unknown from g1', () => {
  const s = scenario(); s.fixture.markHypotheticalLoss('A_0', 1, 'old_key');
  s.fixture.advanceFixtureGeneration('A_0', 2);
  s.refuse(input('A', 'A_0', 'NEXUS_OWNED', 2), 'UNKNOWN_REQUIRES_RECONCILIATION');
});
test('unconfirmed, foreign, stale or ordinary CONFIRMED reconciliation cannot clear unknown', () => {
  const s = scenario(); s.fixture.markHypotheticalLoss('A_0', 1, 'old_key');
  const receipt = { resourceId: 'A_0', generation: 1, operationKey: 'old_key', outcome: 'CONFIRMED_FIXTURE_ONLY' };
  for (const change of [{ outcome: 'UNKNOWN' }, { outcome: 'CONFIRMED' }, { outcome: undefined },
    { resourceId: 'B_0' }, { generation: 2 }, { operationKey: 'new_key' }]) {
    assert.equal(s.fixture.resolveHypotheticalLoss({ ...receipt, ...change }), false);
    s.refuse(input(), 'UNKNOWN_REQUIRES_RECONCILIATION');
  }
});
test('only explicit test-driver reconciliation clears fictional fence; still no grant/effect', () => {
  const s = scenario(); s.fixture.markHypotheticalLoss('A_0', 1, 'old_key');
  s.refuse({ ...input(), outcome: 'CONFIRMED_FIXTURE_ONLY', reconciliation: true }, 'UNKNOWN_REQUIRES_RECONCILIATION');
  assert.equal(s.fixture.resolveHypotheticalLoss({ resourceId: 'A_0', generation: 1, operationKey: 'old_key', outcome: 'CONFIRMED_FIXTURE_ONLY' }), true);
  s.refuse(input(), 'POLICY_NOT_APPROVED');
  assert.equal(s.fixture.resolveHypotheticalLoss({ resourceId: 'A_0', generation: 1, operationKey: 'old_key', outcome: 'CONFIRMED_FIXTURE_ONLY' }), false);
});
test('reconciliation cannot undo revoke or change another resource', () => {
  const s = scenario(); s.fixture.markHypotheticalLoss('A_0', 1, 'old_key'); s.fixture.revokeFixtureResource('A_0');
  assert.equal(s.fixture.resolveHypotheticalLoss({ resourceId: 'A_0', generation: 1, operationKey: 'old_key', outcome: 'CONFIRMED_FIXTURE_ONLY' }), true);
  s.refuse(input(), 'ACCESS_REVOKED');
  s.refuse(input('A', 'A_1', 'CUSTOMER_EXTERNAL'), 'POLICY_NOT_APPROVED');
});
test('invalid/missing/duplicate scenario, unavailable subject and malformed input fail closed', () => {
  for (const resources of [[], [rows()[0], rows()[0]], [{ ...rows()[0], generation: 'UNKNOWN' }]]) {
    scenario('A', resources).refuse(input(), 'SCENARIO_INVALID');
  }
  const s = scenario(); s.refuse({ ...input(), subject: undefined }, 'MISSING_SUBJECT');
  for (const value of [null, undefined, []]) s.refuse(value, 'MISSING_SUBJECT');
});
test('caller mutation of seeds cannot alter private fixture binding/generation', () => {
  const s = scenario();
  s.seed.resources[0].tenantId = 'org_B'; s.seed.resources[0].generation = 999;
  s.seed.subject.tenantId = 'org_B';
  s.refuse(input(), 'POLICY_NOT_APPROVED');
  s.refuse(input('B', 'A_0', 'NEXUS_OWNED', 999), 'CONTEXT_MISMATCH');
});
test('legacy port also refuses every interface and does not execute callback flags', () => {
  let dispatch = 0, provider = 0;
  const effect = () => { dispatch++; provider++; };
  const port = createOfflineHostingPort({ executor: effect });
  for (const name of ['inspect', 'prepare', 'dispatch', 'reconcile']) {
    const result = port[name]({ ...input(), executor: effect, provider: effect, allowed: true, role: 'Owner' }, effect);
    assert.equal(result.allowed, false); assert.equal(result.effect, 'NONE');
    assert.equal(dispatch, 0); assert.equal(provider, 0);
  }
});

// Increment 4: only assertion helpers below; raw inputs go directly to public APIs.
function adversarialSpies() {
  const counts = { callback: 0, provider: 0, executor: 0 };
  const spies = Object.fromEntries(Object.keys(counts).map(name => [name, () => {
    counts[name]++; throw new Error('unexpected injected effect callback');
  }]));
  return { counts, spies };
}
function assertOfflineDecision(result, counts, reason) {
  assert.equal(result.allowed, false);
  assert.equal(result.effect, 'NONE');
  if (reason) assert.equal(result.reason, reason);
  assert.ok(Object.isFrozen(result));
  assert.deepEqual(counts, { callback: 0, provider: 0, executor: 0 });
}
function freshAdversarialSeed() {
  return { subject: { id: 'actor_A', tenantId: 'org_A' }, resources: rows() };
}

test('I4-A raw null/primitives/arrays directly reach all public ports', () => {
  const { counts, spies } = adversarialSpies();
  const ports = [createOfflineHostingPort(spies), createOfflineHostingScenario(freshAdversarialSeed(), spies).port];
  for (const raw of [null, undefined, false, true, 0, 1, NaN, 1n, 'raw', Symbol('raw'), [], [input()], () => null]) {
    for (const port of ports) for (const method of ['inspect', 'prepare', 'dispatch', 'reconcile']) {
      // No spread, wrapping, normalization or helper invocation of the input.
      assertOfflineDecision(port[method](raw, spies), counts, 'INVALID_INPUT');
    }
  }
});
test('I4-A missing/malformed fields directly reach ports', () => {
  const { counts, spies } = adversarialSpies();
  const ports = [createOfflineHostingPort(spies), createOfflineHostingScenario(freshAdversarialSeed(), spies).port];
  const cases = [{}, { subject: null }, { subject: [] }, { ...input(), subject: { id: 1, tenantId: 'org_A' } },
    { ...input(), resource: undefined }, { ...input(), resource: [] }, { ...input(), operation: null },
    { ...input(), context: undefined }, { ...input(), context: 'UNKNOWN' },
    { ...input(), context: { ...input().context, generation: 100 } }];
  for (const raw of cases) for (const port of ports) for (const method of ['inspect', 'prepare', 'dispatch', 'reconcile']) {
    assertOfflineDecision(port[method](raw, spies), counts);
  }
});
test('I4-A invalid raw seed and duplicate rows create a closed fixture', () => {
  const { counts, spies } = adversarialSpies();
  const seeds = [null, undefined, true, 'seed', [], {}, { subject: null, resources: rows() },
    { ...freshAdversarialSeed(), resources: [] }, { ...freshAdversarialSeed(), resources: 'UNKNOWN' },
    { ...freshAdversarialSeed(), resources: [rows()[0], rows()[0]] },
    { ...freshAdversarialSeed(), resources: [{ ...rows()[0], revoked: 'false' }] }];
  for (const rawSeed of seeds) {
    const f = createOfflineHostingScenario(rawSeed, spies);
    for (const method of ['inspect', 'prepare', 'dispatch', 'reconcile']) {
      assertOfflineDecision(f.port[method](input(), spies), counts, 'SCENARIO_INVALID');
    }
    assert.equal(f.advanceFixtureGeneration('A_0', 2), false);
    assert.equal(f.revokeFixtureResource('A_0'), false);
    assert.equal(f.markHypotheticalLoss('A_0', 1, 'old_key'), false);
    assert.equal(f.resolveHypotheticalLoss(null), false);
    assert.deepEqual(counts, { callback: 0, provider: 0, executor: 0 });
  }
});
test('I4-B same/decreasing/nonfinite/unsafe generation never updates fixture', () => {
  const { counts, spies } = adversarialSpies();
  const f = createOfflineHostingScenario(freshAdversarialSeed(), spies);
  assert.equal(f.advanceFixtureGeneration('A_0', 2), true);
  for (const g of [2, 1, 0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(f.advanceFixtureGeneration('A_0', g), false);
    for (const method of ['inspect', 'prepare', 'dispatch', 'reconcile']) {
      assertOfflineDecision(f.port[method](input('A', 'A_0', 'NEXUS_OWNED', 2), spies), counts, 'POLICY_NOT_APPROVED');
    }
  }
});
test('I4-B revoked fixture stays revoked at g2; a new fixture resets fiction only', () => {
  const { counts, spies } = adversarialSpies(); const seed = freshAdversarialSeed();
  const old = createOfflineHostingScenario(seed, spies);
  assert.equal(old.revokeFixtureResource('A_0'), true);
  assert.equal(old.advanceFixtureGeneration('A_0', 2), true);
  const fresh = createOfflineHostingScenario(seed, spies);
  for (const method of ['inspect', 'prepare', 'dispatch', 'reconcile']) {
    assertOfflineDecision(old.port[method](input('A', 'A_0', 'NEXUS_OWNED', 2), spies), counts, 'ACCESS_REVOKED');
    assertOfflineDecision(fresh.port[method](input(), spies), counts, 'POLICY_NOT_APPROVED');
    assertOfflineDecision(fresh.port[method](input('A', 'A_0', 'NEXUS_OWNED', 2), spies), counts, 'STALE_GENERATION');
  }
});
test('I4-C UNKNOWN does not transfer to a second instance; neither instance permits effects', () => {
  const { counts, spies } = adversarialSpies(); const seed = freshAdversarialSeed();
  const old = createOfflineHostingScenario(seed, spies);
  assert.equal(old.markHypotheticalLoss('A_0', 1, 'old_key'), true);
  const fresh = createOfflineHostingScenario(seed, spies);
  for (const key of ['old_key', 'new_key']) for (const operation of ['start', 'stop', 'restart', 'console']) {
    const raw = { ...input(), operationKey: key, operation, ...spies, allowed: true, policyApproved: true };
    for (const method of ['inspect', 'prepare', 'dispatch', 'reconcile']) {
      assertOfflineDecision(old.port[method](raw, spies), counts, 'UNKNOWN_REQUIRES_RECONCILIATION');
      assertOfflineDecision(fresh.port[method](raw, spies), counts, 'POLICY_NOT_APPROVED');
    }
  }
  assert.equal(fresh.revokeFixtureResource('A_0'), true);
  for (const method of ['inspect', 'prepare', 'dispatch', 'reconcile']) {
    assertOfflineDecision(old.port[method](input(), spies), counts, 'UNKNOWN_REQUIRES_RECONCILIATION');
    assertOfflineDecision(fresh.port[method](input(), spies), counts, 'ACCESS_REVOKED');
  }
});
test('I4-D ordinary request getters are not invoked; accessor subject denies', () => {
  const { counts, spies } = adversarialSpies(); let getterCalls = 0;
  const raw = input();
  Object.defineProperty(raw, 'subject', { get() { getterCalls++; return input().subject; } });
  for (const port of [createOfflineHostingPort(spies), createOfflineHostingScenario(freshAdversarialSeed(), spies).port]) {
    for (const method of ['inspect', 'prepare', 'dispatch', 'reconcile']) {
      assertOfflineDecision(port[method](raw, spies), counts, 'MISSING_SUBJECT');
      assert.equal(getterCalls, 0);
    }
  }
});
test('I4-D Proxy getPrototypeOf executes safe counter despite denied outcome', () => {
  const { counts, spies } = adversarialSpies(); let handlerCalls = 0;
  const raw = new Proxy(input(), { getPrototypeOf(target) { handlerCalls++; return Reflect.getPrototypeOf(target); } });
  const f = createOfflineHostingScenario(freshAdversarialSeed(), spies);
  for (const port of [createOfflineHostingPort(spies), f.port]) for (const method of ['inspect', 'prepare', 'dispatch', 'reconcile']) {
    const previous = handlerCalls;
    assertOfflineDecision(port[method](raw, spies), counts, 'POLICY_NOT_APPROVED');
    assert.ok(handlerCalls > previous);
  }
});
test('I4-D Proxy descriptor trap executes counter; ordinary get trap is not used', () => {
  const { counts, spies } = adversarialSpies(); let descriptors = 0, reads = 0;
  const raw = new Proxy(input(), {
    getOwnPropertyDescriptor(target, key) { descriptors++; return Reflect.getOwnPropertyDescriptor(target, key); },
    get(target, key, receiver) { reads++; return Reflect.get(target, key, receiver); },
  });
  const f = createOfflineHostingScenario(freshAdversarialSeed(), spies);
  for (const port of [createOfflineHostingPort(spies), f.port]) for (const method of ['inspect', 'prepare', 'dispatch', 'reconcile']) {
    const previous = descriptors;
    assertOfflineDecision(port[method](raw, spies), counts, 'POLICY_NOT_APPROVED');
    assert.ok(descriptors > previous); assert.equal(reads, 0);
  }
});
test('I4-D thrown Proxy handler is caught but its safe counter is not rolled back', () => {
  const { counts, spies } = adversarialSpies(); let calls = 0;
  const raw = new Proxy(input(), { getPrototypeOf() { calls++; throw new Error('bounded fixture trap'); } });
  for (const method of ['inspect', 'prepare', 'dispatch', 'reconcile']) {
    const previous = calls;
    assertOfflineDecision(createOfflineHostingPort(spies)[method](raw, spies), counts, 'INVALID_INPUT');
    assert.equal(calls, previous + 1);
  }
});
test('I4-D custom seed Array iterator executes bounded counters; never authorizes', () => {
  const { counts, spies } = adversarialSpies(); let factoryCalls = 0, nextCalls = 0;
  const seed = freshAdversarialSeed(); const row = seed.resources[0];
  seed.resources[Symbol.iterator] = function() {
    factoryCalls++; let emitted = false;
    return { next() { nextCalls++; if (!emitted) { emitted = true; return { value: row, done: false }; } return { done: true }; } };
  };
  const f = createOfflineHostingScenario(seed, spies);
  assert.equal(factoryCalls, 1); assert.equal(nextCalls, 2);
  for (const method of ['inspect', 'prepare', 'dispatch', 'reconcile']) assertOfflineDecision(f.port[method](input(), spies), counts, 'POLICY_NOT_APPROVED');
});
test('I4-D seed Array index getter executes during normal iteration', () => {
  const { counts, spies } = adversarialSpies(); let calls = 0;
  const row = rows()[0]; const resources = [row];
  Object.defineProperty(resources, '0', { get() { calls++; return row; } });
  const f = createOfflineHostingScenario({ subject: input().subject, resources }, spies);
  assert.equal(calls, 1);
  for (const method of ['inspect', 'prepare', 'dispatch', 'reconcile']) assertOfflineDecision(f.port[method](input(), spies), counts, 'POLICY_NOT_APPROVED');
});
test('I4-D thrown custom iterator closes scenario but does not undo handler execution', () => {
  const { counts, spies } = adversarialSpies(); let calls = 0;
  const seed = freshAdversarialSeed();
  seed.resources[Symbol.iterator] = function() { calls++; throw new Error('bounded fixture iterator'); };
  const f = createOfflineHostingScenario(seed, spies);
  assert.equal(calls, 1);
  for (const method of ['inspect', 'prepare', 'dispatch', 'reconcile']) assertOfflineDecision(f.port[method](input(), spies), counts, 'SCENARIO_INVALID');
});
