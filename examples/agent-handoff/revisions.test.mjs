import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {dedupe} from '../../skills/nexus-agent-tools/scripts/dedupe.mjs';
import {OFFLINE_REPORT, SYNTHETIC_CSV} from './check.mjs';
import {checkExample} from './revisions.mjs';
import {checkTransactions} from './transactions.mjs';

const header = 'line_id,sku,units';
const batch = (...rows) => [header, ...rows].join('\n');
const expected = {
  quality: {duplicates_removed: 1},
  sku_units: {'SKU-A': 4, 'SKU-B': 5},
  unique_transactions: 3,
  units_total: 9,
};

test('Agent Link control gives 9, versus 11 raw or 7 after dropping IDs', () => {
  const rows = SYNTHETIC_CSV.split('\n').slice(1);
  const sum = lines => lines.reduce((n, row) => n + Number(row.split(',').at(-1)), 0);
  assert.equal(sum(rows), 11);
  assert.equal(sum([...new Set(rows.map(row => row.slice(row.indexOf(',') + 1)))]), 7);
  for (const csv of [SYNTHETIC_CSV, batch(...rows.reverse()).replaceAll('\n', '\r\n') + '\r\n']) {
    assert.deepEqual(checkTransactions(csv), {decision: 'pass', handoff: expected});
  }
});

test('December 28 report replay passes, rejects the altered copy, then passes again', t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected fetch'));
  assert.deepEqual(checkExample(), {decision: 'pass', handoff: expected});
  const copy = {...OFFLINE_REPORT, unique_rows: 4, duplicates_removed: 0};
  assert.throws(() => checkExample(copy), /unique_rows did not match the synthetic contract/);
  assert.deepEqual(checkExample(), {decision: 'pass', handoff: expected});
  assert.equal(fetch.mock.callCount(), 0);
});

test('unrelated input uses real values, quoted fields, nonadjacent repeats and separate IDs', () => {
  const csv = batch('"x,1","Tea ""B""",7', 'x2,"Tea ""B""",7', 'x3,Z,1',
    '"x,1","Tea ""B""","7"', 'x2,"Tea ""B""",7');
  assert.deepEqual(checkTransactions(csv), {decision: 'pass', handoff: {
    quality: {duplicates_removed: 2}, sku_units: {'Tea "B"': 14, Z: 1},
    unique_transactions: 3, units_total: 15,
  }});
});

test('any changed quantity or SKU holds all results in either order', () => {
  for (const [revision, fields] of [
    ['a,X,3', ['units']], ['a,Y,2', ['sku']], ['a,Y,3', ['sku', 'units']],
  ]) {
    for (const [first, last] of [['a,X,2', revision], [revision, 'a,X,2']]) {
      const result = checkTransactions(batch(first, first, 'b,X,2', last, last));
      assert.deepEqual(result, {
        decision: 'review', reason: 'conflicting_revision',
        conflicts: [{first: 1, revision: 4, fields}],
      });
    }
  }
});

test('offsetting revisions and multiple versions never yield a partial total', () => {
  const result = checkTransactions(batch('a,X,2', 'b,Y,5', 'a,X,3', 'b,Y,4', 'a,X,4'));
  assert.deepEqual(result.conflicts, [
    {first: 1, revision: 3, fields: ['units']},
    {first: 2, revision: 4, fields: ['units']},
    {first: 1, revision: 5, fields: ['units']},
  ]);
  assert.equal(result.decision, 'review');
  assert.ok(!('handoff' in result));
  assert.deepEqual(checkTransactions(SYNTHETIC_CSV).handoff, expected);
});

test('text keys stay distinct and safe as JSON properties', () => {
  const {handoff} = checkTransactions(batch('01,__proto__,1', '1,constructor,2', '__proto__,X,1000000'));
  assert.deepEqual(handoff.sku_units, {['__proto__']: 1, constructor: 2, X: 1000000});
  assert.equal(handoff.units_total, 1000003);
});

test('invalid headers, truncated rows, bad IDs and noncanonical sales fail closed', () => {
  for (const csv of [null, '', header, 'id,sku,units\na,X,1', 'sku,line_id,units\nX,a,1',
    'line_id,sku,units,note\na,X,1,memo', 'line_id,sku,sku\na,X,1',
    batch('a,X'), batch('a,"X,1'), batch(',X,1'), batch('a,,1'), batch(' a,X,1'),
    batch('a,"X\nY",2'), batch('a,X,1', 'a,X,2', 'b,Y,invalid'),
    ...['', '-1', '0', '02', ' 2', '2.0', '1e3', '1000001', '9007199254740993']
      .map(n => batch('a,X,' + n))]) {
    assert.throws(() => checkTransactions(csv));
  }
});

test('shared CSV visitor preserves original dedupe output and counts', () => {
  const visited = [];
  const csv = '\uFEFF' + batch('a,X,1', '"a",X,1', 'b,X,1') + '\n';
  const result = dedupe(csv, {onUniqueRow: (row, index) => visited.push([row, index])});
  assert.deepEqual(result, dedupe(csv));
  assert.deepEqual(visited, [[['a', 'X', '1'], 1], [['b', 'X', '1'], 3]]);
  assert.equal(result.output, '\uFEFF' + batch('a,X,1', 'b,X,1') + '\n');
  assert.deepEqual(result.examples, [{first: 1, repeat: 2}]);
});

test('CLI emits only an aggregate on pass and no stdout for review or errors', t => {
  const dir = mkdtempSync(join(tmpdir(), 'nexus-revisions-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const path = join(dir, 'private.csv');
  const cli = fileURLToPath(new URL('./revisions.mjs', import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], {encoding: 'utf8'});
  const example = run();
  assert.equal(example.status, 0);
  assert.equal(example.stdout, JSON.stringify(expected) + '\n');
  assert.equal(example.stderr, '');
  writeFileSync(path, batch('private-id,X,8', 'other-id,X,8'));
  const ok = run('--file', path);
  assert.equal(ok.status, 0);
  assert.equal(JSON.parse(ok.stdout).units_total, 16);
  assert.doesNotMatch(ok.stdout, /private-id|other-id/);
  writeFileSync(path, batch('private-id,SECRET,8', 'private-id,SECRET,9'));
  const held = run('--file', path);
  assert.equal(held.status, 2);
  assert.equal(held.stdout, '');
  assert.equal(JSON.parse(held.stderr).decision, 'review');
  assert.doesNotMatch(held.stderr, /private-id|SECRET|handoff|units_total/);
  writeFileSync(path, Buffer.from([0xff]));
  for (const bad of [run('--file', path), run('--file', path + '.missing'), run('--public-demo')]) {
    assert.equal(bad.status, 1);
    assert.equal(bad.stdout, '');
    assert.doesNotMatch(bad.stderr, /private.csv/);
  }
});

test('CSV visitor cannot mutate the original header or hide spreadsheet risk', () => {
  const csv = batch('a,=X,1', 'b,Y,2');
  const result = dedupe(csv, {onUniqueRow(row, index, headers) {
    row[1] = 'safe';
    headers.length = 0;
  }});
  assert.equal(result.risky, true);
  assert.deepEqual(result, dedupe(csv));
});

test('input bounds allow 50,000 distinct maximum sales and reject excess rows or bytes', () => {
  const rows = Array.from({length: 50000}, (_, i) => i + ',X,1000000');
  const csv = [header, ...rows].join('\n');
  assert.equal(checkTransactions(csv).handoff.units_total, 50_000_000_000);
  assert.throws(() => checkTransactions(csv + '\n0,X,1000000'), /50,000/);
  assert.throws(() => checkTransactions(batch('a,' + 'é'.repeat(1024 * 1024) + ',1')), /2 MiB/);
});
