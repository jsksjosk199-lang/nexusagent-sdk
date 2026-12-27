import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { daily } from './daily.mjs';

const now = new Date('2026-12-27T06:00:00Z');
const trial = ['--max-gross', '010.00', '--max-removed=0', '--try-gross=70', '--try-removed', '1'];

async function setup(t) {
  const request = t.mock.method(globalThis, 'fetch', () => { throw new Error(); });
  t.after(() => assert.equal(request.mock.callCount(), 0));
  const dir = await mkdtemp(join(tmpdir(), 'nexus-daily-preview-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await copyFile(new URL('before.csv', import.meta.url), join(dir, '2026-12-25.csv'));
  await copyFile(new URL('after.csv', import.meta.url), join(dir, '2026-12-26.csv'));
  return dir;
}

test('daily preview keeps the hold and saves normalized limits only in private history', async t => {
  const dir = await setup(t);
  const { code, output } = await daily([dir, ...trial], now);
  assert.equal(code, 2);
  assert.equal(output.decision, 'review');
  assert.deepEqual(output.reasons, ['gross_limit', 'removed_limit']);
  assert.deepEqual(output.preview, {
    schema: 'nexus.stock-watch.replay/v1', checker: 'stock-watch/1', policy_changed: true,
    proposed: { decision: 'pass', reasons: [] }, effect: 'would_clear',
  });
  assert.equal(output.limits, undefined);
  const [name] = await readdir(join(dir, 'history'));
  const path = join(dir, 'history', name);
  const saved = JSON.parse(await readFile(path, 'utf8'));
  assert.deepEqual(saved, { ...output, limits: {
    current: { max_gross: '10', max_removed: 0 }, proposed: { max_gross: '70', max_removed: 1 },
  } });
  assert.doesNotMatch(JSON.stringify(saved), /A12|D09|metrics|stock_total|\.csv|nexus-daily-preview/);
  if (process.platform !== 'win32') assert.equal((await stat(path)).mode & 0o077, 0);
  assert.equal((await daily([dir, ...trial], now)).code, 1);
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), saved);
});

test('a stricter proposal cannot silently replace an existing daily pass', async t => {
  const dir = await setup(t);
  const r = await daily([dir, '--max-gross=70', '--max-removed=1', '--try-gross=10', '--try-removed=0'], now);
  assert.equal(r.code, 0);
  assert.equal(r.output.decision, 'pass');
  assert.equal(r.output.preview.effect, 'would_add');
  assert.equal(r.output.preview.proposed.decision, 'review');
});

test('daily previews require all four limits once, reject uploads and fail closed', async t => {
  const dir = await setup(t);
  for (const [index, flags] of [
    trial.slice(2), trial.slice(0, -2), [...trial, '--max-gross=1000'], [...trial, '--send-public'],
    [...trial, '--details'], ['--try-gross=20', '--try-removed=0'],
  ].entries()) {
    const r = await daily([dir, ...flags], new Date(now.getTime() + index));
    assert.equal(r.code, 1);
    assert.equal(r.output.decision, 'error');
    assert.equal(r.output.preview, undefined);
  }
});
