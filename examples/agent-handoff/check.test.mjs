import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OFFLINE_REPORT,
  SYNTHETIC_CSV,
  buildVerifiedHandoff,
  main,
  runPublicDemo,
} from './check.mjs';

const clone = value => JSON.parse(JSON.stringify(value));

test('synthetic rows distinguish one duplicate from a legitimate identical transaction', () => {
  const rows = SYNTHETIC_CSV.split('\n');
  assert.deepEqual(rows, [
    'line_id,sku,units',
    'line-001,SKU-A,2',
    'line-001,SKU-A,2',
    'line-002,SKU-A,2',
    'line-003,SKU-B,5',
  ]);
  assert.equal(rows.filter(row => row === 'line-001,SKU-A,2').length, 2);
  assert.equal(rows.filter(row => row.endsWith(',SKU-A,2')).length, 3);
});

test('offline report gates a small downstream KPI object', async () => {
  const handoff = await main();
  assert.deepEqual(handoff, {
    schema_version: 1,
    kind: 'verified_csv_kpi',
    source: 'NEXUS /v1/run',
    run_id: '00000000-0000-4000-8000-000000000000',
    quality: {verified: true, input_rows: 4, unique_rows: 3, duplicates_removed: 1},
    chart_data: [
      {metric: 'units_total', value: 9, unit: 'units'},
      {metric: 'unique_transactions', value: 3, unit: 'rows'},
    ],
    units_summary: {count: 3, sum: 9, mean: 3, min: 2, max: 5},
  });
});

test('fails closed on missing data, failed verification, drift, or unexpected totals and types', () => {
  const cases = [
    null,
    {...clone(OFFLINE_REPORT), verified: false},
    {...clone(OFFLINE_REPORT), input_rows: '4'},
    {...clone(OFFLINE_REPORT), unique_rows: 2},
    {...clone(OFFLINE_REPORT), duplicates_removed: 0},
    {...clone(OFFLINE_REPORT), extra: true},
  ];

  const missingColumns = clone(OFFLINE_REPORT);
  delete missingColumns.columns;
  cases.push(missingColumns);

  const wrongType = clone(OFFLINE_REPORT);
  wrongType.columns[2].type = 'text';
  cases.push(wrongType);

  const wrongSum = clone(OFFLINE_REPORT);
  wrongSum.columns[2].sum = 8;
  cases.push(wrongSum);

  const wrongCount = clone(OFFLINE_REPORT);
  wrongCount.columns[2].count = 2;
  cases.push(wrongCount);

  const failedStep = clone(OFFLINE_REPORT);
  failedStep.steps[3].status = 'failed';
  cases.push(failedStep);

  const sameWorker = clone(OFFLINE_REPORT);
  sameWorker.workers.verification = sameWorker.workers.analysis;
  cases.push(sameWorker);

  const paid = clone(OFFLINE_REPORT);
  paid.cost.amount_cents = 1;
  cases.push(paid);

  for (const value of cases) assert.throws(() => buildVerifiedHandoff(value));
});

test('public demo is explicit, fixed-origin, synthetic, and testable without a live call', async () => {
  let calls = 0;
  const fetchMock = async (url, options) => {
    calls += 1;
    assert.equal(url, 'https://www.nexusagent.link/v1/run');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.deepEqual(options.headers, {accept: 'application/json', 'content-type': 'application/json'});
    assert.deepEqual(JSON.parse(options.body), {csv: SYNTHETIC_CSV});
    return new Response(JSON.stringify(OFFLINE_REPORT), {
      status: 200,
      headers: {'content-type': 'application/json; charset=utf-8'},
    });
  };
  assert.deepEqual(await runPublicDemo(fetchMock), buildVerifiedHandoff(OFFLINE_REPORT));
  assert.equal(calls, 1);
  await assert.rejects(() => main('https://example.com'), /Usage/);
});

test('public demo rejects HTTP, content-type, and JSON failures without forwarding data', async () => {
  await assert.rejects(
    () => runPublicDemo(async () => new Response('{}', {status: 503, headers: {'content-type': 'application/json'}})),
    /HTTP 503/,
  );
  await assert.rejects(
    () => runPublicDemo(async () => new Response('{}', {status: 200, headers: {'content-type': 'text/plain'}})),
    /not JSON/,
  );
  await assert.rejects(
    () => runPublicDemo(async () => new Response('{', {status: 200, headers: {'content-type': 'application/json'}})),
    /invalid JSON/,
  );
});
