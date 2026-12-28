import assert from 'node:assert/strict';
import test from 'node:test';
import {quoteDecision, sessionTotal} from './session.mjs';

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

const quote1 = {session_id: 'quote', seq: 1, total_events: 63 * 12 + 94};
const quote2 = {...quote1, seq: 2, total_events: 63 * 12 + 95};

function replayOrders(older, newer) {
  return [[older, newer, newer], [newer, older, newer], [newer, newer, older]];
}

test('a revised quote above its limit retains the selected sequence and total', () => {
  for (const rows of replayOrders(quote1, quote2)) {
    assert.deepEqual(quoteDecision(rows, 850),
      {status: 'determined', seq: 2, value: 851, decision: 'NO'});
    // Adding distinct snapshots would also fail the limit, but has the wrong value.
    assert.equal(sessionTotal(rows, 'delta').value, 1701);
  }
});

test('a decreasing revision wins and a total at the inclusive limit passes', () => {
  const older = {...quote1, total_events: 851};
  const newer = {...quote2, total_events: 850};
  for (const rows of replayOrders(older, newer)) {
    assert.deepEqual(quoteDecision(rows, 850),
      {status: 'determined', seq: 2, value: 850, decision: 'YES'});
  }
});

test('a quote decision requires explicit revisions and one quote identity', () => {
  const missing = {...quote1, seq: undefined};
  const unknownQuote = {status: 'undetermined', seq: null, value: null, decision: null};
  for (const rows of [[], [missing], [missing, quote2]]) {
    assert.deepEqual(quoteDecision(rows, 850), unknownQuote);
  }
  assert.deepEqual(quoteDecision([quote1], 850),
    {status: 'determined', seq: 1, value: 850, decision: 'YES'});
  assert.throws(() => quoteDecision([quote1, {...quote2, session_id: 'other'}], 850), /one quote/);
});

test('a quote decision rejects conflicting snapshots and invalid limits', () => {
  assert.throws(() => quoteDecision([quote2, quote1, {...quote1, total_events: 849}], 850), /Conflicting/);
  for (const limit of [-1, 850.5, Infinity, '850']) {
    assert.throws(() => quoteDecision([quote1], limit), /Invalid limit/);
  }
});
