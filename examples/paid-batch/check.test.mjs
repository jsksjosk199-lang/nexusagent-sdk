import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { run } from './check.mjs';

const key = 'nx_' + 'a1'.repeat(32);
const env = { NEXUS_API_KEY: key };
const csv = 'line_id,units\nA01,2\nA01,2\nA02,5';
const reported = (index = 0) => ({
  ok: true, index, report: {
    workflow: 'csv_report', verified: true, input_rows: 3, unique_rows: 2,
    duplicates_removed: 1, ignored_field: key, columns: [
      { name: 'line_id', type: 'text', count: 2, missing: 0, sum: null, mean: null, min: null, max: null },
      { name: 'units', type: 'number', count: 2, missing: 0, sum: 7, mean: 3.5, min: 2, max: 5 },
    ],
  },
});
const receipt = (...results) => ({ results, remaining: 0, quota_used: results.length });

async function fixture(t, data = csv) {
  const dir = await mkdtemp(join(import.meta.dirname, '.test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'file.csv');
  await writeFile(path, data);
  return path;
}

test('samples and named files stay offline even when a key is present', async t => {
  const options = { env, transport: () => assert.fail('unexpected network request') };
  const sample = await run([], options);
  assert.equal(sample.exit, 0);
  assert.deepEqual(sample.output.files.map(x => x.rows), [4, 2]);
  const local = await run([await fixture(t)], options);
  assert.equal(local.output.mode, 'offline');
  assert.equal(local.output.quota_used, 0);
  assert.equal(local.output.reports_if_sent, 1);
  assert.equal(local.output.files[0].rows, 3);
  assert.equal(JSON.stringify(local).includes('A01'), false);
});

test('require explicit paths, TLS verification, well-formed input and a server key before sending', async t => {
  let calls = 0;
  const transport = () => { calls++; throw Error(); };
  const good = await fixture(t);
  for (const paths of [[], [good, '--send-public'], ['--other.csv'], ['file.txt'], Array(9).fill(good)]) {
    assert.equal((await run(['--send-public', ...paths], { env, transport })).exit, 2);
  }
  for (const data of ['x\nnxag_' + 'a'.repeat(64), '', 'x,y\n1', 'x,x\na,b', 'x\n' + key, 'x\n' + 'é'.repeat(4096),
    'x\n1.0000000000001', Buffer.from([0x61, 0x0a, 0xff])]) {
    const bad = await run(['--send-public', good, await fixture(t, data)], { env, transport });
    assert.equal(bad.exit, 2);
    assert.equal(bad.output.index, 1);
    assert.ok(!JSON.stringify(bad).includes(key));
  }
  const large = await fixture(t, 'a\n' + 'x'.repeat(8190));
  assert.equal((await run([large], { env, transport })).exit, 0);
  assert.equal((await run(['--send-public', ...Array(8).fill(large)], { env, transport })).output.error, 'body_size');
  for (const candidate of ['', 'wrong', undefined, key + '\nOther: value']) {
    assert.equal((await run(['--send-public', good], { env: { NEXUS_API_KEY: candidate }, transport })).exit, 3);
  }
  assert.equal((await run(['--send-public', good], { env: { ...env, NODE_TLS_REJECT_UNAUTHORIZED: '0' }, transport })).exit, 2);
  assert.equal(calls, 0);
});

test('sends one exact request and publishes only safe validated counts and sums', async t => {
  const path = await fixture(t);
  const calls = [];
  const out = await run(['--send-public', path], { env, transport: async (url, init) => {
    calls.push({ url, init });
    return Response.json(receipt(reported()));
  } });
  assert.equal(calls.length, 1);
  const [{ url, init }] = calls;
  assert.equal(url, 'https://www.nexusagent.link/v1/batch');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.Authorization, 'Bearer ' + key);
  assert.equal(init.redirect, 'error');
  assert.equal(init.credentials, 'omit');
  assert.ok(init.signal instanceof AbortSignal);
  assert.deepEqual(JSON.parse(init.body), { reports: [{ csv }] });
  assert.equal(out.exit, 0);
  assert.equal(out.output.quota_used, 1);
  assert.equal(out.output.remaining, 0);
  assert.equal(out.output.results[0].columns[1].sum, 7);
  assert.equal(out.output.results[0].duplicates_removed, 1);
  for (const hidden of [key, path, 'A01', 'line_id', 'ignored_field']) assert.ok(!JSON.stringify(out).includes(hidden));
});

test('partial batch preserves usable results, all charged units, and failing indexes', async t => {
  const path = await fixture(t);
  const partial = { index: 1, ok: false, error: 'busy' };
  const out = await run(['--send-public', path, path], { env,
    transport: async () => Response.json(receipt(reported(), partial)) });
  assert.equal(out.exit, 6);
  assert.equal(out.output.ok, false);
  assert.equal(out.output.quota_used, 2);
  assert.equal(out.output.results[0].verified, true);
  assert.deepEqual(out.output.results[1], partial);
});

test('HTTP failures, redirects, unknown outcomes and bad receipts never retry or echo raw data', async t => {
  const path = await fixture(t);
  const send = async (reply, exit) => {
    let calls = 0;
    const out = await run(['--send-public', path], { env, transport: async () => { calls++; return reply(); } });
    assert.equal(calls, 1);
    assert.equal(out.exit, exit);
    assert.equal(out.output.ok, false);
    assert.ok(!JSON.stringify(out).includes(key));
  };
  for (const [status, exit] of [[401, 3], [403, 3], [429, 4], [413, 2], [503, 5], [302, 5]]) {
    await send(() => new Response(key, { status }), exit);
  }
  await send(() => { throw new Error(key); }, 5);
  await send(() => new Response('not json'), 5);
  await send(() => Response.json({ ...receipt(reported()), remaining: -1 }), 5);
  await send(() => Response.json({ ...receipt(reported()), quota_used: 2 }), 5);
  await send(() => Response.json(receipt(reported(1))), 5);
  await send(() => Response.json(receipt({ index: 0, ok: false, error: key })), 5);
  await send(() => Response.json({ ...receipt(reported()), extra: 'x'.repeat(524289) }), 5);
  for (const change of [{ verified: false }, { input_rows: 2 }, { columns: [] }, { duplicates_removed: 0 }]) {
    const result = reported();
    Object.assign(result.report, change);
    await send(() => Response.json(receipt(result)), 5);
  }
});
