import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { run } from '../stock-watch/check.mjs';
import { accepted, previewFee, simulate } from './simulate.mjs';

const providers = JSON.parse(await readFile(new URL('providers.json', import.meta.url), 'utf8'));
const steady = providers.find(p => p.id === 'steady');

test('local discovery, negotiation, reliability tie-break and fallback produce only a mock allocation', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw Error('Unexpected network request'); });
  const r = await simulate();
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(r.simulation, true);
  assert.equal(r.payments, false);
  assert.deepEqual(r.quotes.map(q => [q.id, q.quote_micro, q.within_budget]), [
    ['stale', '8000', true], ['steady', '10019', true], ['backup', '10019', true], ['premium', '14000', false],
  ]);
  assert.deepEqual(r.attempts, [{ id: 'stale', verified: false }, { id: 'steady', verified: true }]);
  assert.equal(r.selected, 'steady');
  assert.equal(r.stock_decision, 'review');
  assert.deepEqual(r.allocation, { simulation: true, asset: 'USDC', amount_micro: '10019',
    fee_bps: 500, platform_micro: '500', provider_micro: '9519' });
  assert.deepEqual(await simulate({ providers: providers.toReversed() }), r);
});

test('budget, reliability, absent skill or all failed checks leave zero allocations', async () => {
  for (const policy of [{ budget_micro: '7499' }, { min_reliability_bps: 10000 },
    { providers: [{ ...steady, skill: 'plan' }] }, { budget_micro: '10000' }]) {
    const r = await simulate(policy);
    assert.equal(r.selected, null);
    assert.equal(r.allocation, null);
    assert.equal(r.attempts.length, policy.budget_micro === '10000' ? 1 : 0);
  }
  assert.equal((await simulate({ budget_micro: '10019' })).selected, 'steady');
});

test('verification binds the two pinned input CSVs, local exit and every summary field', async () => {
  const paths = ['before', 'after'].map(x => fileURLToPath(new URL('../stock-watch/' + x + '.csv', import.meta.url)));
  const csvs = await Promise.all(paths.map(async p => (await readFile(p, 'utf8')).replaceAll('\r\n', '\n').trimEnd()));
  const result = await run([...paths, '--local', '--max-gross', '10', '--max-removed', '0']);
  assert.equal(accepted(csvs, result), true);
  assert.equal(accepted(csvs.toReversed(), result), false);
  assert.equal(accepted([csvs[0].replace('A12', 'A13'), csvs[1]], result), false);
  assert.equal(accepted(csvs, { ...result, code: 0 }), false);
  for (const field of Object.keys(result.output)) {
    const copy = structuredClone(result);
    delete copy.output[field];
    assert.equal(accepted(csvs, copy), false);
  }
});

test('integer fee floors and conserves every micro-USDC including at 24 digits', () => {
  for (const amount of ['1', '19', '20', '10019', '9'.repeat(24)]) {
    const r = previewFee(amount);
    assert.equal(BigInt(r.platform_micro), BigInt(amount) / 20n);
    assert.equal(BigInt(r.platform_micro) + BigInt(r.provider_micro), BigInt(amount));
  }
  for (const amount of ['0', '-1', '01', '1.1', '1e5', '9'.repeat(25), 100]) assert.throws(() => previewFee(amount));
});

test('invalid price, floor, score, duplicate identity or unrecognized behavior fail closed', async () => {
  for (const patch of [{ ask_micro: '12.50' }, { floor_micro: '99999' },
    { reliability_bps: 10001 }, { behavior: 'external' }]) {
    await assert.rejects(simulate({ providers: [{ ...steady, ...patch }] }));
  }
  await assert.rejects(simulate({ providers: [steady, steady] }));
  await assert.rejects(simulate({ min_reliability_bps: 0.98 }));
  await assert.rejects(simulate({ budget_micro: '0' }));
});
