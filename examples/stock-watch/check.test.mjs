import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEMO_INPUT, EXPECTED_RESULT } from '../reconcile/check.mjs';
import { run } from './check.mjs';
import { daily } from './daily.mjs';

const dir = fileURLToPath(new URL('.', import.meta.url));
const files = [join(dir, 'before.csv'), join(dir, 'after.csv')];
const options = ['--max-gross', '10', '--max-removed', '0'];
const remote = [...files, ...options, '--send-public'];
const token = 'nxag_' + 'a'.repeat(64);

async function fixture(t, value) {
  const tmp = await mkdtemp(join(dir, 'fixture-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const path = join(tmp, 'input.csv');
  await writeFile(path, value);
  return path;
}

test('no opt-in means no HTTP call and no pass verdict', async () => {
  let calls = 0;
  const preview = await run(files, { request: async () => { calls++; }, token });
  assert.equal(calls, 0);
  assert.deepEqual(preview, { code: 0, output: { decision: 'preview', before_rows: 4, after_rows: 4 } });
  const stdout = execFileSync(process.execPath, [join(dir, 'check.mjs'), ...files], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(stdout), preview.output);
});

test('one opt-in call sends exactly the two public snapshots and returns a review', async () => {
  const calls = [];
  const result = await run(remote, { token, request: async (url, init) => {
    calls.push({ url, init });
    return Response.json({ ...EXPECTED_RESULT, untrusted: 'raw-secret' });
  } });
  assert.equal(calls.length, 1);
  const [{ url, init }] = calls;
  assert.equal(url, 'https://www.nexusagent.link/v1/reconcile');
  assert.equal(init.method, 'POST');
  assert.equal(init.redirect, 'error');
  assert.ok(init.signal instanceof AbortSignal);
  assert.equal(init.headers['X-Nexus-Agent-Token'], token);
  const request = JSON.parse(init.body);
  assert.deepEqual({ ...request, before: request.before.trimEnd(), after: request.after.trimEnd() }, DEMO_INPUT);
  assert.equal(result.code, 2);
  assert.equal(result.output.decision, 'review');
  assert.deepEqual(result.output.reasons, ['gross_limit', 'removed_limit']);
  assert.equal(result.output.net, '0');
  assert.equal(result.output.gross, '70');
  assert.doesNotMatch(JSON.stringify(result.output), /raw-secret|nxag_|A12/);
});

test('boundaries pass, anonymous clients send no token, and decimal comparisons are exact', async () => {
  const atLimit = { ...EXPECTED_RESULT, decision: 'pass', reasons: [], rules: { max_gross: '70', max_removed: 1 } };
  const request = async (_, init) => {
    assert.equal(init.headers['X-Nexus-Agent-Token'], undefined);
    return Response.json(atLimit);
  };
  const args = [...files, '--send-public', '--max-removed', '1', '--max-gross'];
  const result = await run([...args, '70.000'], { request, token: '' });
  assert.equal(result.code, 0);
  assert.equal(result.output.decision, 'pass');
  const below = '69.999999999999';
  const review = await run([...args, below], { token: '', request: async () =>
    Response.json({ ...atLimit, rules: { ...atLimit.rules, max_gross: below }, decision: 'review', reasons: ['gross_limit'] }) });
  assert.equal(review.code, 2);
});

test('enforces two-column inputs, handles escaped quotes and reordered headers', async t => {
  const a = await fixture(t, 'item,qty\r\n"a,""b",0.5\r\n');
  const b = await fixture(t, 'qty,item\n1,A\n2,B');
  const result = await run([a, b, '--key', 'item', '--measure', 'qty']);
  assert.deepEqual(result.output, { decision: 'preview', before_rows: 1, after_rows: 2 });
});

test('invalid snapshots, limits, tokens and options never send any data', async t => {
  let calls = 0;
  const check = async (args, value = token) => {
    const result = await run(args, { token: value, request: async () => { calls++; } });
    assert.equal(result.code, 1);
    assert.equal(result.output.decision, 'error');
    assert.doesNotMatch(JSON.stringify(result.output), /private|nxag_/);
  };
  for (const value of ['sku,stock\n' + token + ',1', 'sku,stock,private\na,1,p', 'sku,stock\na,1\n"a",2', 'sku,stock\n ,1',
    'sku,stock\na,1e4', 'sku,stock\na,private', 'sku,stock\n' + 'é'.repeat(4096) + ',1', Buffer.from([0xff])]) {
    await check([await fixture(t, value), files[1], '--send-public']);
  }
  await check([...files, '--max-removed', '-1', '--send-public']);
  await check([...files, '--max-gross', '1e3', '--send-public']);
  await check([...files, '--send-public', '--unexpected']);
  await check(remote, 'nxag_private');
  assert.equal(calls, 0);
});

test('HTTP errors, transport failures and contradictory or incomplete replies fail closed', async () => {
  const fakeResponses = [
    () => new Response('private', { status: 429 }),
    () => new Response('private', { status: 302 }),
    () => { throw new Error('private'); },
    () => new Response('private'),
    () => Response.json({ decision: 'pass' }),
    () => Response.json({ ...EXPECTED_RESULT, reasons: [] }),
    () => Response.json({ ...EXPECTED_RESULT, decision: 'pass' }),
    () => Response.json({ ...EXPECTED_RESULT, gains: '0' }),
    () => Response.json({ ...EXPECTED_RESULT, before_rows: 3 }),
    () => Response.json({ ...EXPECTED_RESULT, rules: { max_gross: '9', max_removed: 0 } }),
  ];
  for (const request of fakeResponses) {
    const result = await run(remote, { token, request });
    assert.equal(result.code, 1);
    assert.equal(result.output.decision, 'error');
    assert.doesNotMatch(JSON.stringify(result.output), /private|nxag_|A12/);
  }
});

test('local evaluation matches the fixed contract without any request or token', async () => {
  let requests = 0;
  const offline = { request: async () => { requests++; }, token: 'invalid' };
  const result = await run([...files, ...options, '--local'], offline);
  assert.equal(result.code, 2);
  for (const [field, value] of Object.entries(result.output)) assert.deepEqual(value, EXPECTED_RESULT[field]);
  const pass = await run([...files, '--local', '--max-gross', '70', '--max-removed', '1'], offline);
  assert.equal(pass.code, 0);
  assert.equal(pass.output.decision, 'pass');
  assert.equal((await run([...remote, '--local'], offline)).code, 1);
  assert.equal(requests, 0);
});

test('signed quantities and sub-unit changes remain exact at the decimal limits', async t => {
  const a = await fixture(t, 'sku,stock\n"p,""x",-0.000000000001\n01,999999999999999999999999\n1,5\n');
  const b = await fixture(t, 'stock,sku\n5,1\n999999999999999999999999,01\n0.000000000001,"p,""x"');
  const result = await run([a, b, '--local', '--max-gross', '0.000000000001']);
  assert.equal(result.code, 2);
  assert.equal(result.output.gross, '0.000000000002');
  assert.equal(result.output.net, '0.000000000002');
  assert.equal(result.output.before_total, '1000000000000000000000003.999999999999');
  assert.equal(result.output.unchanged, 2);
  assert.equal(result.output.changed, 1);
});

test('removing a zero-quantity product triggers a review even at zero gross movement', async t => {
  const a = await fixture(t, 'sku,stock\nA,0\nB,1');
  const b = await fixture(t, 'sku,stock\nB,1\nC,0');
  const result = await run([a, b, '--local']);
  assert.equal(result.code, 2);
  assert.equal(result.output.gross, '0');
  assert.equal(result.output.added, 1);
  assert.equal(result.output.removed, 1);
  assert.deepEqual(result.output.reasons, ['removed_limit']);
});

test('larger local snapshots stay local and row and byte caps fail closed', async t => {
  const rows = n => 'sku,stock\n' + Array.from({ length: n }, (_, i) => i + ',1').join('\n');
  const a = await fixture(t, rows(50000));
  const large = await run([a, a, '--local']);
  assert.equal(large.code, 0);
  assert.equal(large.output.unchanged, 50000);
  let requests = 0;
  const hosted = await run([a, a, '--send-public'], { request: () => { requests++; } });
  assert.equal(hosted.code, 1);
  assert.equal(requests, 0);
  const b = await fixture(t, rows(50001));
  assert.equal((await run([b, files[0], '--local'])).code, 1);
  const c = await fixture(t, 'sku,stock\n' + 'x'.repeat(2 * 1024 * 1024) + ',0');
  assert.equal((await run([c, files[0], '--local'])).code, 1);
});

test('hosted results must match the inputs, even when internally consistent', async () => {
  for (const alterations of [
    { before_total: '101', after_total: '101' },
    { gross: '72', gains: '36', losses: '36' },
    { changed: 1, unchanged: 2 },
  ]) {
    const result = await run(remote, {
      token: '', request: async () => Response.json({ ...EXPECTED_RESULT, ...alterations }),
    });
    assert.equal(result.code, 1);
    assert.equal(result.output.decision, 'error');
  }
});

async function dailyDir(t) {
  const work = await mkdtemp(join(dir, 'daily-'));
  t.after(() => rm(work, { recursive: true, force: true }));
  await writeFile(join(work, '2028-02-28.csv'), DEMO_INPUT.before);
  await writeFile(join(work, '2028-02-29.csv'), DEMO_INPUT.after);
  return work;
}

test('daily runner selects completed UTC dates, keeps private receipts and never overwrites one', async t => {
  const work = await dailyDir(t);
  const now = new Date('2028-03-01T00:01:00Z');
  const review = await daily([work, ...options], now);
  assert.deepEqual(review, { code: 2, output: {
    checked_at: now.toISOString(), before: '2028-02-28', after: '2028-02-29',
    decision: 'review', reasons: ['gross_limit', 'removed_limit'] } });
  const history = join(work, 'history');
  const [name] = await readdir(history);
  const receipt = join(history, name);
  assert.deepEqual(JSON.parse(await readFile(receipt, 'utf8')), review.output);
  if (process.platform !== 'win32') {
    assert.equal((await stat(receipt)).mode & 0o077, 0);
    assert.equal((await stat(history)).mode & 0o077, 0);
  }
  const args = [work, '--max-gross', '70', '--max-removed', '1'];
  assert.equal((await daily(args, now)).code, 1);
  assert.deepEqual(JSON.parse(await readFile(receipt, 'utf8')), review.output);
  const pass = await daily(args, new Date(now.getTime() + 1000));
  assert.equal(pass.code, 0);
  assert.equal(pass.output.decision, 'pass');
  assert.equal((await readdir(history)).length, 2);
});

test('daily checks block missing or invalid days, upload flags and unavailable receipts', async t => {
  const work = await dailyDir(t);
  const now = new Date('2028-03-01T01:00:00Z');
  assert.equal((await daily([work, '--send-public'], now)).code, 1);
  assert.equal((await daily([work, '--', '--send-public'], now)).code, 1);
  await writeFile(join(work, 'history'), 'occupied');
  assert.equal((await daily([work, '--max-gross=70', '--max-removed=1'], now)).code, 1);
  await rm(join(work, 'history'));
  const absent = await daily([work], new Date('2028-03-02T01:00:00Z'));
  assert.equal(absent.code, 1);
  assert.equal(absent.output.decision, 'error');
  await writeFile(join(work, '2028-02-29.csv'), 'sku,stock\nA12,private');
  const invalid = await daily([work], now);
  assert.equal(invalid.code, 1);
  assert.equal((await readdir(join(work, 'history'))).length, 2);
  assert.doesNotMatch(JSON.stringify(invalid.output), /A12|private|daily-/);
});
