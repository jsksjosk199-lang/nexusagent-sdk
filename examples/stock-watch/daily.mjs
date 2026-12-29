import { lstat, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isEntry } from './files.mjs';
import { guard } from './guard.mjs';
import { parseArgs } from 'node:util';
import { run } from './check.mjs';

const usage = 'Usage: node examples/stock-watch/daily.mjs DIRECTORY [--key sku] [--measure stock] [--max-gross 0] [--max-removed 0] [--try-gross 70 --try-removed 1]';
const error = message => ({ code: 1, output: { decision: 'error', message } });

// One check per invocation. Dates refer to the last two completed UTC days.
// No CLI arguments can enable network access or change the output destination.
export async function daily(args, now = new Date()) {
  let parsed;
  try {
    parsed = parseArgs({ args, tokens: true, allowPositionals: true, options: {
      key: { type: 'string', default: 'sku' }, measure: { type: 'string', default: 'stock' },
      'max-gross': { type: 'string', default: '0' }, 'max-removed': { type: 'string', default: '0' },
      'try-gross': { type: 'string' }, 'try-removed': { type: 'string' },
    } });
  } catch {
    return error(usage);
  }
  const names = parsed.tokens.filter(t => t.kind === 'option').map(t => t.name);
  if (parsed.positionals.length !== 1 || new Set(names).size !== names.length) return error(usage);
  const [dir] = parsed.positionals;
  const day = ago => new Date(now.getTime() - ago * 86400000).toISOString().slice(0, 10);
  const before = day(2), after = day(1);
  const path = date => join(dir, date + '.csv');
  const { key, measure, 'max-gross': gross, 'max-removed': removed } = parsed.values;
  const preview = parsed.values['try-gross'] !== undefined || parsed.values['try-removed'] !== undefined;
  let result, privateLimits;
  if (preview) {
    // Forward the original flags so the replay guard can reject omissions and duplicates.
    const flags = parsed.tokens.filter(t => t.kind === 'option').map(t => '--' + t.name + '=' + t.value);
    result = await guard(['--history=' + dir, '--days', '1', '--details', ...flags], now);
  } else {
    result = await run(['--local', '--key=' + key, '--measure=' + measure,
      '--max-gross=' + gross, '--max-removed=' + removed, '--', path(before), path(after)], { distinctFiles: true });
  }
  const { decision } = result.output;
  const reasons = result.output.checks?.[0].current.reasons ?? result.output.reasons ?? [];
  const output = { checked_at: now.toISOString(), before, after, decision, reasons };
  if (preview && result.code !== 1) {
    const { schema, checker, policy_changed, checks, limits } = result.output;
    const { proposed, effect } = checks[0];
    output.preview = { schema, checker, policy_changed, proposed, effect };
    privateLimits = limits;
  }
  if (result.code === 1) output.message = 'Check the dated CSV files, permissions and options.';
  try {
    // Only the private history file includes the supplied limits. Never store measured amounts.
    const history = join(dir, 'history');
    await mkdir(history, { mode: 0o700 }).catch(e => { if (e.code !== 'EEXIST') throw e; });
    const info = await lstat(history);
    if (!info.isDirectory() || (process.platform !== 'win32' && (info.mode & 0o077))) {
      return error('Use a private history directory with owner-only permissions.');
    }
    const name = now.toISOString().replaceAll(':', '-') + '.json';
    const record = privateLimits ? { ...output, limits: privateLimits } : output;
    await writeFile(join(history, name), JSON.stringify(record) + '\n', { mode: 0o600, flag: 'wx' });
  } catch {
    return error('Could not save the local receipt. Check directory access and disk space.');
  }
  return { code: result.code, output };
}

if (import.meta.main ?? isEntry(import.meta.url)) {
  const result = await daily(process.argv.slice(2));
  console.log(JSON.stringify(result.output));
  if (result.code !== 0) {
    const detail = result.code === 2 ? result.output.reasons.join(', ') : result.output.message;
    console.error('NEXUS Stock Watch | HOLD | ' + result.output.decision + ' | ' + detail);
  }
  process.exitCode = result.code;
}
