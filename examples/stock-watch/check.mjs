import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const endpoint = 'https://www.nexusagent.link/v1/reconcile';
const maxBytes = 8192;
const usage = 'Usage: node examples/stock-watch/check.mjs BEFORE.csv AFTER.csv [--key sku] [--measure stock] [--max-gross 0] [--max-removed 0] [--send-public]';

class WatchError extends Error {}

async function readSnapshot(path) {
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
    if (length > maxBytes) throw new WatchError('Each CSV must be at most 8192 UTF-8 bytes.');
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
  const ids = new Set();
  for (const line of lines) {
    const row = cells(line);
    const id = row[headers.indexOf(key)];
    if (!id.trim() || ids.has(id)) throw new WatchError('IDs must be nonblank and unique in each file.');
    if (!/^-?\d{1,24}(?:\.\d{1,12})?$/.test(row[headers.indexOf(measure)]))
      throw new WatchError('Use plain decimal measures with up to 24 whole and 12 fractional digits.');
    ids.add(id);
  }
  return ids.size;
}

// Keep comparisons exact, including threshold values with twelve fractional digits.
function units(text) {
  if (typeof text !== 'string' || !/^-?\d{1,32}(?:\.\d{1,12})?$/.test(text))
    throw new WatchError('Invalid amount in the NEXUS response.');
  const [whole, fraction = ''] = text.split('.');
  return BigInt(whole + fraction.padEnd(12, '0'));
}

function summary(report, input, counts) {
  const bad = () => { throw new WatchError('Unexpected or inconsistent NEXUS response.'); };
  if (report?.version !== 1 || report.before_rows !== counts.before_rows ||
      report.after_rows !== counts.after_rows || report.rules?.max_removed !== input.max_removed ||
      units(report.rules.max_gross) !== units(input.max_gross)) bad();
  const { before_total, after_total, net, gross, gains, losses, removed, added, changed, unchanged } = report;
  if (![removed, added, changed, unchanged].every(n => Number.isSafeInteger(n) && n >= 0) ||
      removed + changed + unchanged !== counts.before_rows ||
      added + changed + unchanged !== counts.after_rows ||
      units(gains) < 0n || units(losses) < 0n ||
      units(gross) !== units(gains) + units(losses) ||
      units(net) !== units(gains) - units(losses) ||
      units(net) !== units(after_total) - units(before_total) ||
      report.balanced !== (units(net) === 0n)) bad();
  const reasons = [];
  if (units(gross) > units(input.max_gross)) reasons.push('gross_limit');
  if (removed > input.max_removed) reasons.push('removed_limit');
  const decision = reasons.length ? 'review' : 'pass';
  if (report.decision !== decision || !Array.isArray(report.reasons) ||
      report.reasons.length !== reasons.length || !reasons.every(r => report.reasons.includes(r))) bad();
  return { decision, reasons, ...counts, before_total, after_total, net, gross, gains, losses,
    removed, added, changed, unchanged };
}

export async function run(args, { request = fetch, token } = {}) {
  try {
    const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
      key: { type: 'string', default: 'sku' }, measure: { type: 'string', default: 'stock' },
      'max-gross': { type: 'string', default: '0' }, 'max-removed': { type: 'string', default: '0' },
      'send-public': { type: 'boolean' },
    } });
    if (positionals.length !== 2) throw new WatchError(usage);
    const { key, measure, 'max-gross': max_gross, 'max-removed': limit } = values;
    if (![key, measure].every(h => h.trim() && h.length <= 128 && !/[\r\n\t]/.test(h)) ||
        key.toLowerCase() === measure.toLowerCase() || !/^\d{1,24}(?:\.\d{1,12})?$/.test(max_gross) ||
        !/^\d{1,5}$/.test(limit) || Number(limit) > 50000) throw new WatchError(usage);
    const [before, after] = await Promise.all(positionals.map(readSnapshot));
    const counts = { before_rows: inspect(before, key, measure), after_rows: inspect(after, key, measure) };
    if (!values['send-public']) return { code: 0, output: { decision: 'preview', ...counts } };

    if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') throw new WatchError('TLS verification required.');
    const input = { before, after, key, measure, max_gross, max_removed: Number(limit) };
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
    const output = summary(await response.json(), input, counts);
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
