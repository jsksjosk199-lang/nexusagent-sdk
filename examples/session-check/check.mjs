// Offline reference for the three fixed examples. No CSV parser or network needed.
import assert from 'node:assert/strict';
import {quoteDecision, sessionTotal} from './session.mjs';

for (const [id, last, kept, sum, candidates] of [
  ['A', 'S1,3', 2, 6, [6, 9]],
  ['B', 'S3,3', 3, 9, [9]],
  ['C', 'S1,4', 3, 10, [7, 10]]
]) {
  // The fixtures contain only simple IDs and integers, no quoted CSV.
  const lines = ['S1,3', 'S2,3', last];
  const distinct = [...new Set(lines)];
  const rowSum = distinct.reduce((n, line) => n + Number(line.split(',')[1]), 0);
  assert.deepEqual([distinct.length, rowSum], [kept, sum]);

  const rows = lines.map(line => {
    const [session_id, n] = line.split(',');
    return {session_id, total_events: Number(n)};
  });
  const result = sessionTotal(rows);
  assert.deepEqual(result, id === 'B'
    ? {status: 'determined', value: 9}
    : {status: 'undetermined', value: null});

  // Two hypothetical producers assigned these sequence numbers. Real input
  // needs its own stable sequence and count_kind, never an inferred file order.
  const sequenced = rows.map((row, i) => ({...row, seq: [1, 1, 2][i]}));
  const alternatives = ['cumulative', 'delta'].map(kind => sessionTotal(sequenced, kind).value);
  assert.deepEqual([...new Set(alternatives)], candidates);
  const outcome = result.value ?? 'undetermined (' + candidates.join(' or ') + ')';
  console.log('Case', id, '| kept', kept, '| distinct row sum', rowSum, '| session total', outcome);
}

const limit = 850;
const first = {session_id: 'quote', seq: 1, total_events: 63 * 12 + 94};
const second = {...first, seq: 2, total_events: 63 * 12 + 95};

for (const [name, older, newer, expected] of [
  ['Increasing revision', first, second, {status: 'determined', seq: 2, value: 851, decision: 'NO'}],
  ['Decreasing revision', {...first, total_events: 851}, {...second, total_events: 850},
    {status: 'determined', seq: 2, value: 850, decision: 'YES'}]
]) {
  const result = quoteDecision([newer, newer, older], limit);
  assert.deepEqual(result, expected);
  console.log(name, '| selected seq', result.seq, '| total', result.value, '| decision', result.decision);
}
