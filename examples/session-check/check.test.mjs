import assert from 'node:assert/strict';
import test from 'node:test';
import {sessionTotal} from './session.mjs';

const a = {session_id: 'S1', total_events: 3, seq: 1};
const b = {...a, session_id: 'S2'};
const next = {...a, seq: 2};
const update = {...next, total_events: 4};
const unknown = {status: 'undetermined', value: null};
const determined = value => ({status: 'determined', value});

test('repeated sessions require both stable sequence numbers and count_kind', () => {
  for (const report of [a, next, update]) {
    assert.deepEqual(sessionTotal([a, b, report]), unknown);
    const unsequenced = {...report, seq: undefined};
    for (const kind of ['delta', 'cumulative']) {
      assert.deepEqual(sessionTotal([unsequenced, b, a], kind), unknown);
    }
  }
  assert.deepEqual(sessionTotal([a, b, {...a, session_id: 'S3'}]), determined(9));
});

test('a resend counts once, equal increments with different sequences count twice', () => {
  assert.deepEqual(sessionTotal([a, b, a], 'delta'), determined(6));
  assert.deepEqual(sessionTotal([a, b, next, a], 'delta'), determined(9));
});

test('out-of-order snapshots use the largest sequence for each session', () => {
  const rows = [update, b, a, update, a];
  assert.deepEqual(sessionTotal(rows, 'cumulative'), determined(7));
  assert.deepEqual(sessionTotal(rows, 'delta'), determined(10));
});

test('a conflicting replay is rejected even if superseded by a later snapshot', () => {
  for (const kind of ['delta', 'cumulative']) {
    assert.throws(() => sessionTotal([a, update, {...a, total_events: 7}], kind), /Conflicting/);
  }
});

test('invalid counts, identifiers, kinds and unsafe totals fail explicitly', () => {
  assert.throws(() => sessionTotal([a], 'latest'), /count_kind/);
  for (const invalid of [{session_id: ' '}, {seq: -1}, {total_events: 1.5}]) {
    assert.throws(() => sessionTotal([{...a, ...invalid}]), TypeError);
  }
  assert.throws(() => sessionTotal([a, {...b, total_events: Number.MAX_SAFE_INTEGER}]), /Unsafe/);
});
