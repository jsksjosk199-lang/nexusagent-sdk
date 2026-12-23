import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const endpoint = 'https://www.nexusagent.link/v1/reconcile';
const usage = 'Usage: node examples/stock-watch/check.mjs BEFORE.csv AFTER.csv [--key sku] [--measure stock] [--max-gross 0] [--max-removed 0] [--local | --send-public]';

class WatchError extends Error {}

async function readSnapshot(path, maxBytes) {
  // A replaced or growing file cannot cause an unbounded read.
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    if (!(await file.stat()).isFile()) throw new WatchError('Use regular CSV files.');
    const bytes = Buffer.alloc(maxBytes + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await file.read(bytes, length, bytes.length - length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length > maxBytes) throw new WatchError('Each CSV must be at most ' + maxBytes + ' UTF-8 bytes.');
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length));
  } finally {
    await file.close();
  }
}

// Only accept two columns to avoid accidentally uploading other stock-export fields.
function inspect(csv, key, measure) {
  if (/n(?:xag|x|r)_[a-f0-9]{64}/i.test(csv)) throw new WatchError('Possible credential in input.');
  const lines = csv.split(/\r\n?|\n/).filter(Boolean);
  if (lines.length < 2 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(csv))
    throw new WatchError('Use a header and at least one data row in each file.');
  const cells = line => {
    const pair = /^("(?:[^"]|"")*"|[^",]*),("(?:[^"]|"")*"|[^",]*)$/.exec(line);
    if (!pair) throw new WatchError('Use exactly two CSV columns and one line per record.');
    return pair.slice(1).map(v => v.startsWith('"') ? v.slice(1, -1).replaceAll('""', '"') : v);
  };
  const headers = cells(lines.shift()).map(name => name.trim().normalize('NFC'));
  if (!headers.includes(key) || !headers.includes(measure))
    throw new WatchError('Both files must have the selected key and measure headers.');
  if (lines.length > 50000) throw new WatchError('Use at most 50000 data rows per file.');
  const ids = new Map();
  for (const line of lines) {
    const row = cells(line);
    const id = row[headers.indexOf(key)];
    if (!id.trim() || ids.has(id)) throw new WatchError('IDs must be nonblank and unique in each file.');
    if (!/^-?\d{1,24}(?:\.\d{1,12})?$/.test(row[headers.indexOf(measure)]))
      throw new WatchError('Use plain decimal measures with up to 24 whole and 12 fractional digits.');
    ids.set(id, units(row[headers.indexOf(measure)]));
  }
  return ids;
}

// Keep comparisons exact, including threshold values with twelve fractional digits.
function units(text) {
  if (typeof text !== 'string' || !/^-?\d{1,32}(?:\.\d{1,12})?$/.test(text))
    throw new WatchError('Invalid amount in the NEXUS response.');
  const [whole, fraction = ''] = text.split('.');
  return BigInt(whole + fraction.padEnd(12, '0'));
}

function decimal(value) {
  const digits = (value < 0n ? -value : value).toString().padStart(13, '0');
  const fraction = digits.slice(-12).replace(/0+$/, '');
  return (value < 0n ? '-' : '') + digits.slice(0, -12) + (fraction ? '.' + fraction : '');
}

// Recompute the expected counts and amounts directly from the two input maps.
// Missing IDs still count as additions/removals when their quantity is zero.
function compare(before, after, input) {
  let oldTotal = 0n, newTotal = 0n, gains = 0n, losses = 0n;
  let added = 0, removed = 0, changed = 0, unchanged = 0;
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(id) ?? 0n, current = after.get(id) ?? 0n;
    oldTotal += old;
    newTotal += current;
    if (!before.has(id)) added++;
    else if (!after.has(id)) removed++;
    else if (old !== current) changed++;
    else unchanged++;
    if (current > old) gains += current - old;
    else losses += old - current;
  }
  const reasons = [];
  if (gains + losses > units(input.max_gross)) reasons.push('gross_limit');
  if (removed > input.max_removed) reasons.push('removed_limit');
  return { decision: reasons.length ? 'review' : 'pass', reasons, before_rows: before.size,
    after_rows: after.size, before_total: decimal(oldTotal), after_total: decimal(newTotal),
    net: decimal(newTotal - oldTotal), gross: decimal(gains + losses), gains: decimal(gains),
    losses: decimal(losses), removed, added, changed, unchanged };
}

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

export async function run(args, { request = fetch, token } = {}) {
  try {
    const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
      key: { type: 'string', default: 'sku' }, measure: { type: 'string', default: 'stock' },
      'max-gross': { type: 'string', default: '0' }, 'max-removed': { type: 'string', default: '0' },
      local: { type: 'boolean' }, 'send-public': { type: 'boolean' },
    } });
    if (positionals.length !== 2 || (values.local && values['send-public'])) throw new WatchError(usage);
    const { key, measure, 'max-gross': max_gross, 'max-removed': limit } = values;
    if (![key, measure].every(h => h.trim() && h.length <= 128 && !/[\r\n\t]/.test(h)) ||
        key.toLowerCase() === measure.toLowerCase() || !/^\d{1,24}(?:\.\d{1,12})?$/.test(max_gross) ||
        !/^\d{1,5}$/.test(limit) || Number(limit) > 50000) throw new WatchError(usage);
    const maxBytes = values.local ? 2 * 1024 * 1024 : 8192;
    const [before, after] = await Promise.all(positionals.map(path => readSnapshot(path, maxBytes)));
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
    if (!response.ok) throw new WatchError('NEXUS returned HTTP ' + response.status + '.');
    const output = summary(await response.json(), input, expected);
    if (token && response.headers?.get('X-Nexus-Attribution') === 'unmatched') output.attribution = 'unmatched';
    return { code: output.decision === 'pass' ? 0 : 2, output };
  } catch (error) {
    // Never print raw paths, CSV values, tokens, response bodies or transport errors.
    const message = error instanceof WatchError ? error.message :
      error?.code?.startsWith?.('ERR_PARSE_ARGS') ? usage : 'Check file access, UTF-8, network and service response.';
    return { code: 1, output: { decision: 'error', message } };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await run(process.argv.slice(2));
  console.log(JSON.stringify(result.output));
  process.exitCode = result.code;
}
