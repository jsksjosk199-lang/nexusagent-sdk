import { responseJson } from '../../js/response.js';
import { readSnapshot, isEntry } from './files.mjs';
import { parseArgs } from 'node:util';
import { WatchError, compare, inspect, limits, units, validColumns } from './core.mjs';

const endpoint = 'https://www.nexusagent.link/v1/reconcile';
const usage = 'Usage: node examples/stock-watch/check.mjs BEFORE.csv AFTER.csv [--key sku] [--measure stock] [--max-gross 0] [--max-removed 0] [--local | --send-public]';

function summary(report, input, expected) {
  const bad = () => { throw new WatchError('Unexpected or inconsistent NEXUS response.'); };
  if (report?.version !== 1 || report.rules?.max_removed !== input.max_removed ||
      units(report.rules.max_gross) !== units(input.max_gross) ||
      report.balanced !== (expected.net === '0') || report.decision !== expected.decision ||
      !Array.isArray(report.reasons) || report.reasons.length !== expected.reasons.length ||
      !expected.reasons.every(r => report.reasons.includes(r))) bad();
  for (const key of ['before_rows', 'after_rows', 'removed', 'added', 'changed', 'unchanged'])
    if (report[key] !== expected[key]) bad();
  for (const key of ['before_total', 'after_total', 'net', 'gross', 'gains', 'losses'])
    if (units(report[key]) !== units(expected[key])) bad();
  return expected;
}

export async function run(args, { request = fetch, token, distinctFiles = false } = {}) {
  try {
    const { positionals, values, tokens } = parseArgs({ args, tokens: true, allowPositionals: true, options: {
      key: { type: 'string', default: 'sku' }, measure: { type: 'string', default: 'stock' },
      'max-gross': { type: 'string', default: '0' }, 'max-removed': { type: 'string', default: '0' },
      local: { type: 'boolean' }, 'send-public': { type: 'boolean' },
    } });
    const names = tokens.filter(t => t.kind === 'option').map(t => t.name);
    if (new Set(names).size !== names.length) throw new WatchError(usage);
    if (positionals.length !== 2 || (values.local && values['send-public'])) throw new WatchError(usage);
    const { key, measure, 'max-gross': max_gross, 'max-removed': limit } = values;
    if (!validColumns(key, measure)) throw new WatchError(usage);
    try { limits(max_gross, limit); } catch { throw new WatchError(usage); }
    const maxBytes = values.local ? 2 * 1024 * 1024 : 8192;
    const seen = distinctFiles ? new Set() : undefined;
    const [before, after] = await Promise.all(positionals.map(path => readSnapshot(path, maxBytes, seen)));
    const old = inspect(before, key, measure), current = inspect(after, key, measure);
    if (!values.local && !values['send-public']) return { code: 0, output: {
      decision: 'preview', before_rows: old.size, after_rows: current.size } };
    const input = { before, after, key, measure, max_gross, max_removed: Number(limit) };
    const expected = compare(old, current, input);
    if (values.local) return { code: expected.decision === 'pass' ? 0 : 2, output: expected };

    if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') throw new WatchError('TLS verification required.');
    const headers = { 'content-type': 'application/json', 'user-agent': 'nexus-stock-watch/1' };
    token ??= process.env.NEXUS_AGENT_TOKEN;
    if (token) {
      if (!/^nxag_[0-9a-f]{64}$/.test(token)) throw new WatchError('Invalid NEXUS_AGENT_TOKEN format.');
      headers['X-Nexus-Agent-Token'] = token;
    }
    const response = await request(endpoint, {
      method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(20000), headers, body: JSON.stringify(input),
    });
    const output = summary(await responseJson(response), input, expected);
    if (token && response.headers?.get('X-Nexus-Attribution') === 'unmatched') output.attribution = 'unmatched';
    return { code: output.decision === 'pass' ? 0 : 2, output };
  } catch (error) {
    // Never print raw paths, CSV values, tokens, response bodies or transport errors.
    const message = error instanceof WatchError ? error.message :
      error?.code?.startsWith?.('ERR_PARSE_ARGS') ? usage : 'Check file access, UTF-8, network and service response.';
    return { code: 1, output: { decision: 'error', message } };
  }
}

if (import.meta.main ?? isEntry(import.meta.url)) {
  const result = await run(process.argv.slice(2));
  console.log(JSON.stringify(result.output));
  process.exitCode = result.code;
}
