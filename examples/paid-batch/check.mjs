// One job, at most one POST. No network or credentials unless --send-public is first.
import { constants, open } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { preflightBatch, preflightLimits } from './batch-preflight.mjs';

const endpoint = 'https://www.nexusagent.link/v1/batch';
const secretPattern = /n(?:xag|x|r)_[a-f0-9]{64}/i;
const samples = [
  { csv: 'line_id,units,region\nA01,2,West\nA02,5,\nA01,2,West\nA03,2,West' },
  { csv: 'sku,stock\nA,40\nB,60' },
];
const fail = (exit, error, details = {}) => ({ exit, output: { ok: false, error, ...details } });
const count = n => Number.isSafeInteger(n) && n >= 0;

async function readCsv(path) {
  // Bound the read even if the file grows between stat and read.
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size < 1 || stat.size > preflightLimits.csv_bytes) throw Error();
    const bytes = Buffer.alloc(preflightLimits.csv_bytes + 1);
    let size = 0;
    while (size < bytes.length) {
      const { bytesRead } = await file.read(bytes, size, bytes.length - size, null);
      if (!bytesRead) break;
      size += bytesRead;
    }
    if (size !== stat.size) throw Error();
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, size));
  } finally {
    await file.close();
  }
}

// Only release validated aggregates, never echo filenames, headers, cells, IDs or remote messages.
function resultFor(item, file) {
  const { index } = file;
  if (item?.index !== index) throw Error();
  if (item.ok === false && ['invalid_csv', 'busy', 'verification_failed'].includes(item.error))
    return { index, ok: false, error: item.error };
  const r = item.report;
  if (item.ok !== true || r?.workflow !== 'csv_report' || r.verified !== true ||
      r.input_rows !== file.rows || !count(r.unique_rows) || !r.unique_rows ||
      !count(r.duplicates_removed) || r.unique_rows + r.duplicates_removed !== r.input_rows ||
      !Array.isArray(r.columns) || r.columns.length !== file.columns) throw Error();
  const columns = r.columns.map(c => {
    if (typeof c.name !== 'string' || !c.name || !count(c.count) || !count(c.missing) ||
        c.count + c.missing !== r.unique_rows || !['text', 'number', 'empty'].includes(c.type) ||
        (c.type === 'empty') !== (c.count === 0) ||
        ![c.sum, c.mean, c.min, c.max].every(v => c.type === 'number' ? Number.isFinite(v) : v === null))
      throw Error();
    return { type: c.type, count: c.count, missing: c.missing, sum: c.sum };
  });
  return { index, ok: true, verified: true, input_rows: r.input_rows, unique_rows: r.unique_rows,
    duplicates_removed: r.duplicates_removed, columns };
}

async function receipt(response, files) {
  if (response.status !== 200 || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type')))
    throw Error();
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > 512 * 1024) throw Error();
    chunks.push(chunk);
  }
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  if (!Array.isArray(data.results) || data.results.length !== files.length ||
      data.quota_used !== files.length || !count(data.remaining)) throw Error();
  const results = files.map(file => resultFor(data.results[file.index], file));
  const ok = results.every(item => item.ok);
  return { exit: ok ? 0 : 6, output: { ok, mode: 'paid', quota_used: data.quota_used,
    remaining: data.remaining, results } };
}

export async function run(args, { env = process.env, transport = fetch } = {}) {
  const send = args[0] === '--send-public';
  const paths = send ? args.slice(1) : args;
  if ((send && !paths.length) || paths.length > preflightLimits.max_reports ||
      paths.some(p => p.startsWith('-') || !/\.csv$/i.test(p) || secretPattern.test(p)))
    return fail(2, 'usage', { hint: 'Use [--send-public] followed by 1–8 public .csv files, or no arguments for offline samples.' });

  const reports = paths.length ? [] : samples;
  for (const [index, path] of paths.entries()) {
    let csv;
    try { csv = await readCsv(path); }
    catch { return fail(2, 'file', { index, hint: 'Use a readable regular UTF-8 CSV of 1–8192 bytes.' }); }
    if (secretPattern.test(csv)) return fail(2, 'possible_credential', { index });
    reports.push({ csv });
  }
  const check = preflightBatch(reports);
  if (!check.ok) return fail(2, check.code, { index: check.index, hint: check.error });
  if (!send) return { exit: 0, output: { ...check, mode: 'offline', quota_used: 0, reports_if_sent: reports.length } };

  const key = env.NEXUS_API_KEY;
  if (typeof key !== 'string' || !/^nx_[a-f0-9]{64}$/.test(key)) return fail(3, 'key_required');
  if (env.NODE_TLS_REJECT_UNAUTHORIZED === '0') return fail(2, 'tls_verification_required');
  try {
    const response = await transport(endpoint, {
      method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store',
      signal: AbortSignal.timeout(60_000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ reports }),
    });
    if (response.status === 401) return fail(3, 'invalid_key');
    if (response.status === 403) return fail(3, 'subscription_unavailable');
    if (response.status === 429) return fail(4, 'quota_exceeded');
    if ([400, 413, 415].includes(response.status)) return fail(2, 'request_rejected', { status: response.status });
    return await receipt(response, check.files);
  } catch {
    return fail(5, 'unconfirmed', { hint: 'Quota may have been used. Check billing before retrying.' });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { exit, output } = await run(process.argv.slice(2));
  process.stdout.write(JSON.stringify(output) + '\n');
  process.exitCode = exit;
}
