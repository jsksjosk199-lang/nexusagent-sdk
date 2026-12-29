import {boundedText,discard} from '../../js/response.js';
import {pathToFileURL} from 'node:url';

const ENDPOINT = 'https://www.nexusagent.link/v1/run';

export const SYNTHETIC_CSV = [
  'line_id,sku,units',
  'line-001,SKU-A,2',
  'line-001,SKU-A,2', // exact duplicate: removed once
  'line-002,SKU-A,2', // legitimate identical transaction: line_id keeps it
  'line-003,SKU-B,5',
].join('\n');

export const OFFLINE_REPORT = deepFreeze({
  workflow: 'csv_report',
  input_rows: 4,
  unique_rows: 3,
  duplicates_removed: 1,
  columns: [
    {name: 'line_id', type: 'text', missing: 0, count: 3, sum: null, mean: null, min: null, max: null},
    {name: 'sku', type: 'text', missing: 0, count: 3, sum: null, mean: null, min: null, max: null},
    {name: 'units', type: 'number', missing: 0, count: 3, sum: 9, mean: 3, min: 2, max: 5},
  ],
  steps: ['parse', 'deduplicate', 'analyze', 'verify'].map(name => ({name, status: 'completed'})),
  verified: true,
  run_id: '00000000-0000-4000-8000-000000000000',
  elapsed_ms: 1,
  workers: {analysis: 'offline-analysis', verification: 'offline-verification'},
  cost: {amount_cents: 0, currency: 'USD'},
});

const topFields = [
  'columns', 'cost', 'duplicates_removed', 'elapsed_ms', 'input_rows', 'run_id',
  'steps', 'unique_rows', 'verified', 'workers', 'workflow',
];
const columnFields = ['count', 'max', 'mean', 'min', 'missing', 'name', 'sum', 'type'];

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

function plainObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }
}

function exactFields(value, fields, label) {
  plainObject(value, label);
  const actual = Object.keys(value).sort();
  if (JSON.stringify(actual) !== JSON.stringify(fields)) {
    throw new Error(`${label} has missing or unexpected fields`);
  }
}

function exact(value, expected, label) {
  if (value !== expected) throw new Error(`${label} did not match the synthetic contract`);
}

function validateColumn(column, expected) {
  exactFields(column, columnFields, `column ${expected.name}`);
  for (const field of columnFields) exact(column[field], expected[field], `${expected.name}.${field}`);
}

export function buildVerifiedHandoff(report) {
  exactFields(report, topFields, 'report');
  exact(report.workflow, 'csv_report', 'workflow');
  exact(report.verified, true, 'verified');
  exact(report.input_rows, 4, 'input_rows');
  exact(report.unique_rows, 3, 'unique_rows');
  exact(report.duplicates_removed, 1, 'duplicates_removed');
  exact(report.input_rows - report.unique_rows, report.duplicates_removed, 'row counts');

  if (!Array.isArray(report.columns) || report.columns.length !== 3) {
    throw new Error('columns must contain the three expected fields');
  }
  const expectedColumns = OFFLINE_REPORT.columns;
  for (let index = 0; index < expectedColumns.length; index += 1) {
    validateColumn(report.columns[index], expectedColumns[index]);
  }

  if (!Array.isArray(report.steps) || report.steps.length !== 4) {
    throw new Error('steps must contain four completed stages');
  }
  for (let index = 0; index < OFFLINE_REPORT.steps.length; index += 1) {
    exactFields(report.steps[index], ['name', 'status'], `step ${index + 1}`);
    exact(report.steps[index].name, OFFLINE_REPORT.steps[index].name, `step ${index + 1} name`);
    exact(report.steps[index].status, 'completed', `step ${index + 1} status`);
  }

  if (typeof report.run_id !== 'string' || !report.run_id) throw new Error('run_id is missing');
  if (!Number.isInteger(report.elapsed_ms) || report.elapsed_ms < 0) throw new Error('elapsed_ms is invalid');
  exactFields(report.workers, ['analysis', 'verification'], 'workers');
  if (typeof report.workers.analysis !== 'string' || !report.workers.analysis ||
      typeof report.workers.verification !== 'string' || !report.workers.verification ||
      report.workers.analysis === report.workers.verification) {
    throw new Error('worker labels must be distinct');
  }
  exactFields(report.cost, ['amount_cents', 'currency'], 'cost');
  exact(report.cost.amount_cents, 0, 'cost.amount_cents');
  exact(report.cost.currency, 'USD', 'cost.currency');

  const {count, sum, mean, min, max}=report.columns[2];
  return {
    schema_version: 1,
    kind: 'verified_csv_kpi',
    source: 'NEXUS /v1/run',
    run_id: report.run_id,
    quality: {
      verified: report.verified,
      input_rows: report.input_rows,
      unique_rows: report.unique_rows,
      duplicates_removed: report.duplicates_removed,
    },
    chart_data: [
      {metric: 'units_total', value: sum, unit: 'units'},
      {metric: 'unique_transactions', value: report.unique_rows, unit: 'rows'},
    ],
    units_summary: {count, sum, mean, min, max},
  };
}

export async function runPublicDemo(fetchImplementation = globalThis.fetch) {
  if (typeof fetchImplementation !== 'function') throw new Error('fetch is unavailable');
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') throw new Error('TLS verification required');
  const response = await fetchImplementation(ENDPOINT, {
    credentials: 'omit', cache: 'no-store',
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
    headers: {accept: 'application/json', 'content-type': 'application/json'},
    body: JSON.stringify({csv: SYNTHETIC_CSV}),
  });
  if (response?.status !== 200 || response.redirected) {
    discard(response?.body);
    throw new Error('NEXUS report failed with HTTP ' + response?.status);
  }
  const contentType = response.headers?.get?.('content-type') ?? '';
  if (contentType.split(';')[0].toLowerCase().trim() !== 'application/json') {
    discard(response.body);
    throw new Error('NEXUS report was not JSON');
  }
  let report;
  try {
    report = JSON.parse(await boundedText(response));
  } catch {
    throw new Error('NEXUS report contained invalid JSON');
  }
  return buildVerifiedHandoff(report);
}

export async function main(argument = process.argv[2]) {
  if (argument === undefined) return buildVerifiedHandoff(OFFLINE_REPORT);
  if (argument === '--public-demo') return runPublicDemo();
  throw new Error('Usage: node check.mjs [--public-demo]');
}

const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === entry) {
  if (process.argv.length > 3) { console.error('Unexpected arguments'); process.exitCode = 1; }
  else main().then(value => {
    console.log(JSON.stringify(value, null, 2));
  }).catch(() => {
    console.error('NEXUS_HANDOFF_FAIL');
    process.exitCode = 1;
  });
}
