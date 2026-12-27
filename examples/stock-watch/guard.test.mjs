import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { guard } from './guard.mjs';

const version = { schema: 'nexus.stock-watch.replay/v1', checker: 'stock-watch/1' };
const pair = ['before.csv', 'after.csv'].map(name => fileURLToPath(new URL(name, import.meta.url)));
const limits = (gross = '10', removed = '0', trialGross = '70', trialRemoved = '1') =>
  ['--max-gross', gross, '--max-removed', removed, '--try-gross', trialGross, '--try-removed', trialRemoved];

beforeEach(t => {
  const request = t.mock.method(globalThis, 'fetch', () => { throw Error('Unexpected network request'); });
  t.after(() => assert.equal(request.mock.callCount(), 0));
});

async function fixtures(t, entries) {
  const dir = await mkdtemp(join(tmpdir(), 'private-guard-'));
  t.after(async () => {
    try {
      assert.deepEqual((await readdir(dir)).sort(), Object.keys(entries).sort());
      for (const [name, csv] of Object.entries(entries)) assert.equal(await readFile(join(dir, name), 'utf8'), csv);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  for (const [name, csv] of Object.entries(entries)) await writeFile(join(dir, name), csv);
  return dir;
}

async function expectError(args, now) {
  const { code, output } = await guard(args, now);
  assert.equal(code, 1, args.join(' '));
  assert.deepEqual(output, { ...version, decision: 'error', error: output.error });
  assert.match(output.error, /^[a-zA-Z0-9_-]+$/);
  assert.doesNotMatch(output.error, /private|secret|\.csv/i);
}

test('a looser policy can clear the hold only in the simulation', async () => {
  const result = await guard([...pair, ...limits()]);
  assert.deepEqual(result, { code: 2, output: {
    ...version, decision: 'review', policy_changed: true,
    summary: { checks: 1, current_holds: 1, proposed_holds: 0, would_clear: 1, would_add: 0 },
    checks: [{
      current: { decision: 'review', reasons: ['gross_limit', 'removed_limit'] },
      proposed: { decision: 'pass', reasons: [] }, effect: 'would_clear',
    }],
  } });
});

test('details opt in to limits and aggregates without identifying products or files', async () => {
  const { code, output } = await guard([...pair, ...limits(), '--details']);
  assert.equal(code, 2);
  assert.deepEqual(output.limits, {
    current: { max_gross: '10', max_removed: 0 }, proposed: { max_gross: '70', max_removed: 1 },
  });
  const { gross, net, gains, losses, removed } = output.checks[0].metrics;
  assert.deepEqual({ gross, net, gains, losses, removed }, { gross: '70', net: '0', gains: '35', losses: '35', removed: 1 });
  assert.doesNotMatch(JSON.stringify(output), /A12|B07|C05|K11|D09|\.csv|examples/i);
});

test('inclusive limits and a one-trillionth difference preserve the current pass', async () => {
  const same = await guard([...pair, ...limits('70.000', '1', '70', '1')]);
  assert.equal(same.code, 0);
  assert.equal(same.output.policy_changed, false);
  assert.equal(same.output.checks[0].effect, 'unchanged');
  const { code, output } = await guard([...pair, ...limits('70', '1', '69.999999999999', '1')]);
  assert.equal(code, 0);
  assert.equal(output.decision, 'pass');
  assert.equal(output.checks[0].effect, 'would_add');
  assert.deepEqual(output.checks[0].proposed.reasons, ['gross_limit']);
});

test('three consecutive comparisons distinguish a zero-stock removal, a change and reordering', async t => {
  const header = 'private_key,private_count\n';
  const dir = await fixtures(t, {
    '2024-02-27.csv': header + 'secretA,10\nsecretB,5\nsecretC,0\n',
    '2024-02-28.csv': header + 'secretA,10\nsecretB,5\n',
    '2024-02-29.csv': header + 'secretA,30\nsecretB,5\n',
    '2024-03-01.csv': header + 'secretB,5\nsecretA,30\n',
  });
  const args = ['--history', dir, '--through', '2024-03-01', '--days', '3',
    '--key', 'private_key', '--measure', 'private_count', ...limits('10', '1', '70', '0')];
  const { code, output } = await guard(args);
  assert.equal(code, 2);
  assert.equal(output.decision, 'review');
  assert.deepEqual(output.summary, { checks: 3, current_holds: 1, proposed_holds: 1, would_clear: 1, would_add: 1 });
  assert.deepEqual(output.checks.map(c => c.effect), ['would_add', 'would_clear', 'unchanged']);
  assert.deepEqual(output.checks[0].proposed.reasons, ['removed_limit']);
  assert.deepEqual(output.checks[1].current.reasons, ['gross_limit']);
  assert.equal(output.checks[2].current.decision, 'pass');
  assert.equal(output.checks[2].proposed.decision, 'pass');
  for (const report of [output, (await guard([...args, '--details'])).output]) {
    assert.doesNotMatch(JSON.stringify(report), /private|secret|\.csv/i);
  }
});

test('missing snapshots and duplicate IDs abort replay without partial results or raw errors', async t => {
  const dir = await fixtures(t, {
    '2024-01-01.csv': 'sku,stock\nsecret,1\n',
    '2024-01-02.csv': 'sku,stock\nsecret,2\n',
    '2024-01-03.csv': 'sku,stock\nsecret,3\nsecret,4\n',
  });
  const history = ['--history', dir, '--days', '2', ...limits(), '--details'];
  await expectError([...history, '--through', '2024-01-02']);
  await expectError([...history, '--through', '2024-01-03']);
  await expectError([pair[0], join(dir, 'private-missing.csv'), ...limits()]);
});

test('reject incomplete, ambiguous, out-of-range and network options', async () => {
  for (const flags of [
    ...[0, 2, 4, 6].map(i => limits().toSpliced(i, 2)),
    limits('-1'), limits('1', '0.5'), limits('1', '0', '0.0000000000001'), limits('1', '0', '1', '50001'),
    [...limits(), '--send-public'], [...limits(), '--unknown'], [...limits(), '--max-gross=10'],
    [...limits(), '--details', '--details'], [...limits(), '--history', 'private', '--days', '1'],
  ]) await expectError([...pair, ...flags]);
});

test('only completed UTC days can be replayed, defaulting to yesterday', async t => {
  const now = new Date('2025-01-01T00:00:01Z');
  const day = offset => new Date(now.getTime() + offset * 86400000).toISOString().slice(0, 10);
  const entries = {};
  for (let offset = -33; offset <= 1; offset++) {
    entries[day(offset) + '.csv'] = 'sku,stock\nsecret,' + (offset < 0 ? '1' : '100') + '\n';
  }
  const dir = await fixtures(t, entries);
  const args = ['--history', dir, ...limits()];
  assert.equal((await guard([...args, '--days', '1'], now)).code, 0);
  assert.equal((await guard([...args, '--days', '31'], now)).output.summary.checks, 31);
  for (const date of [day(0), day(1), '2024-02-30', '2024-1-01']) {
    await expectError([...args, '--days', '1', '--through', date], now);
  }
  for (const n of ['0', '32', '1.5']) await expectError([...args, '--days', n, '--through', day(-1)], now);
});

test('reject the same underlying file but allow separately saved identical data', async t => {
  const { link } = await import('node:fs/promises');
  await expectError([pair[0], pair[0], ...limits()]);
  const data = 'sku,stock\nA,20\n';
  const dir = await fixtures(t, { 'first.csv': data, 'next.csv': data });
  const a = join(dir, 'first.csv'), b = join(dir, 'next.csv');
  assert.equal((await guard([a, b, ...limits()])).code, 0);
  const alias = join(dir, 'alias.csv');
  await link(a, alias);
  try { await expectError([a, alias, ...limits()]); }
  finally { await rm(alias); }
});

test('a CLI launched through a symlink still reports a hold', { skip: process.platform === 'win32' }, async t => {
  const { symlink } = await import('node:fs/promises');
  const { spawnSync } = await import('node:child_process');
  const dir = await mkdtemp(join(tmpdir(), 'guard-link-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const alias = join(dir, 'guard.mjs');
  await symlink(fileURLToPath(new URL('guard.mjs', import.meta.url)), alias);
  const result = spawnSync(process.execPath, [alias, ...pair, ...limits()], { encoding: 'utf8' });
  assert.equal(result.status, 2);
  assert.equal(JSON.parse(result.stdout).decision, 'review');
});
