import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sample, summarize } from './demo.mjs';

test('manual trigger runs just the two offline Code nodes in order', () => {
  const flow = JSON.parse(readFileSync(new URL('./weekly-calls.json', import.meta.url)));
  assert.equal(flow.active, false);
  assert.deepEqual(flow.nodes.map(n => [n.type, n.typeVersion]), [
    ['n8n-nodes-base.manualTrigger', 1], ['n8n-nodes-base.code', 2], ['n8n-nodes-base.code', 2],
  ]);
  const names = flow.nodes.map(n => n.name);
  assert.deepEqual(Object.keys(flow.connections), names.slice(0, 2));
  for (const [i, n] of flow.nodes.entries()) {
    assert.equal(n.credentials, undefined);
    if (i === 0) continue;
    assert.equal(n.parameters.mode, 'runOnceForAllItems');
    assert.equal(n.parameters.language, 'javaScript');
    assert.deepEqual(flow.connections[names[i - 1]], { main: [[{ node: n.name, type: 'main', index: 0 }]] });
  }
});

test('replays collapse while unknown classifications and reasons stay visible', () => {
  const r = summarize(sample());
  assert.deepEqual(r, {
    decision: 'pass', location: 'A', monday: '2026-12-14', sunday: '2026-12-20',
    received: 12, replays_removed: 2, unique_calls: 10, real_jobs: 8, booked: 4, not_booked: 3,
    not_booked_reasons: { price: 1, no_slot: 1, other: 0, unknown: 1 },
    booking_unknown: 1, non_job: 1, unclassified: 1,
  });
  assert.deepEqual(summarize(sample().reverse()), r);
});

test('same facts with different IDs count separately, reordered fields do not', () => {
  const row = sample()[0].json;
  const reordered = Object.fromEntries(Object.entries(row).reverse());
  const result = summarize([{json: row}, {json: reordered}, {json: {...row, call_id: 'c01'}}]);
  assert.equal(result.booked, 2);
  assert.equal(result.replays_removed, 1);
});

test('conflicts stop the entire report regardless of input order', () => {
  for (const rows of [sample(true), sample(true).reverse()]) {
    assert.throws(() => summarize(rows), /Conflicting call ID/);
  }
});

test('reject mixed weeks, locations, unapproved fields and inconsistent classifications', () => {
  assert.throws(() => summarize([]), /Missing weekly batch/);
  for (const patch of [
    { location: 'B' }, { day: '2026-12-13' }, { day: '2026-12-21' }, { day: '2026-12-1x' },
    { call_id: ' ' }, { note: 'excluded' }, { reason: 'price' }, { real_job: null },
    { booked: 'false' }, { booked: false, reason: 'custom text' }, { real_job: false },
  ]) assert.throws(() => summarize([{ json: { ...sample()[0].json, ...patch } }]));
});

test('CLI reports the successful week and suppresses totals on conflict', () => {
  const run = (...args) => spawnSync(process.execPath, [
    fileURLToPath(new URL('./demo.mjs', import.meta.url)), ...args,
  ], { encoding: 'utf8' });
  const pass = run();
  assert.equal(pass.status, 0);
  assert.match(pass.stdout, /PASS.*10 unique calls/);
  const hold = run('--conflict');
  assert.equal(hold.status, 2);
  assert.equal(hold.stdout, '');
  assert.match(hold.stderr, /^HOLD.*Conflicting call ID/);
  assert.equal(run('--send').status, 1);
});
