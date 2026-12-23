import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEMO_INPUT, EXPECTED_RESULT } from '../reconcile/check.mjs';
import { run } from './check.mjs';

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
