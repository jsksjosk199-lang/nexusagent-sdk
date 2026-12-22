import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const directory = new URL('./', import.meta.url);
const PUBLIC_DEMO_ORIGIN = 'https://www.nexusagent.link/';

export const PUBLIC_DEMO_INPUT = Object.freeze({
  before: 'id,item,stock\n001,Lamp,2\n002,Desk,1\n003,Chair,4\n005,Shelf,7',
  after: 'stock,id,item\n2,001,Lamp\n5,002,Desk\n3,004,Stool\n7,005,Shelf',
  key: 'id',
});

export async function loadInput() {
  const [before, after] = await Promise.all([
    readFile(new URL('before.csv', directory), 'utf8'),
    readFile(new URL('after.csv', directory), 'utf8'),
  ]);
  return { before: before.trimEnd(), after: after.trimEnd(), key: 'id' };
}

function loopbackBase(value) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
    throw new Error('Refusing non-loopback target; start a local service and pass http://127.0.0.1:PORT');
  }
  url.pathname = '/';
  url.search = '';
  url.hash = '';
  return url;
}

async function jsonPost(url, body, headers = {}) {
  const response = await fetch(url, {
    method: 'POST',
    redirect: 'error',
    headers: {
      accept: 'application/json, text/event-stream',
      'content-type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${url.pathname} returned HTTP ${response.status}: ${text.slice(0, 200)}`);
  return { response, value: parseJsonOrSse(text, response.headers.get('content-type')) };
}

function parseJsonOrSse(text, contentType = '') {
  if (!text.trim()) return null;
  if (!contentType?.includes('text/event-stream')) return JSON.parse(text);
  const data = text.split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim())
    .filter((line) => line && line !== '[DONE]');
  if (!data.length) throw new Error('MCP response contained no SSE data');
  return JSON.parse(data.at(-1));
}

function unwrapMcp(rpc) {
  if (rpc?.error) throw new Error(`MCP error ${rpc.error.code}: ${rpc.error.message}`);
  const result = rpc?.result;
  if (result?.isError) throw new Error('csv_diff returned an MCP tool error');
  if (result?.structuredContent) return result.structuredContent;
  const text = result?.content?.find((part) => part.type === 'text')?.text;
  if (typeof text !== 'string') throw new Error('MCP csv_diff returned no structured or text result');
  return JSON.parse(text);
}

function unwrapA2a(rpc) {
  if (rpc?.error) throw new Error(`A2A error ${rpc.error.code}: ${rpc.error.message}`);
  const candidates = [
    rpc?.result?.parts,
    rpc?.result?.status?.message?.parts,
    rpc?.result?.artifacts?.[0]?.parts,
  ];
  for (const parts of candidates) {
    const text = parts?.find((part) => part.kind === 'text' || part.type === 'text')?.text;
    if (typeof text === 'string') return JSON.parse(text);
  }
  throw new Error('A2A response contained no text result');
}

export function validateDiff(value) {
  const expectedKeys = ['added', 'after_rows', 'before_rows', 'changed', 'changes', 'removed', 'truncated', 'unchanged', 'version'];
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Diff result must be an object');
  if (JSON.stringify(Object.keys(value).sort()) !== JSON.stringify(expectedKeys)) {
    throw new Error(`Unexpected result fields: ${Object.keys(value).sort().join(', ')}`);
  }
  const counts = { version: 1, before_rows: 4, after_rows: 4, added: 1, removed: 1, changed: 1, unchanged: 2 };
  for (const [field, expected] of Object.entries(counts)) {
    if (value[field] !== expected) throw new Error(`Expected ${field}=${expected}, received ${value[field]}`);
  }
  if (value.truncated !== false) throw new Error('Expected this three-change sample not to be truncated');
  if (!Array.isArray(value.changes) || value.changes.length !== 3) throw new Error('Expected three change details');

  const normalized = value.changes.map((change) => {
    const allowed = ['after_row', 'before_row', 'columns', 'kind'];
    if (!change || JSON.stringify(Object.keys(change).sort()) !== JSON.stringify(allowed)) {
      throw new Error('A change detail contains unexpected fields');
    }
    if (!['added', 'removed', 'changed'].includes(change.kind) || !Array.isArray(change.columns)) {
      throw new Error('A change detail has an invalid kind or columns');
    }
    return change;
  }).sort((a, b) => a.kind.localeCompare(b.kind));

  const [added, changed, removed] = normalized;
  if (added.kind !== 'added' || added.before_row !== null || added.after_row !== 3) {
    throw new Error('Added-row position does not match the sample');
  }
  if (changed.kind !== 'changed' || changed.before_row !== 2 || changed.after_row !== 2 ||
      JSON.stringify(changed.columns) !== JSON.stringify([3])) {
    throw new Error('Changed-row position or changed columns do not match the sample');
  }
  if (removed.kind !== 'removed' || removed.before_row !== 3 || removed.after_row !== null) {
    throw new Error('Removed-row position does not match the sample');
  }
  return value;
}

export async function runRest(base, input) {
  const { value } = await jsonPost(new URL('v1/diff', base), input);
  return validateDiff(value);
}

export async function runMcp(base, input) {
  const endpoint = new URL('mcp', base);
  const initialized = await jsonPost(endpoint, {
    jsonrpc: '2.0',
    id: 'nexus-diff-init',
    method: 'initialize',
    params: {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'nexus-csv-diff-example', version: '1.0.0' },
    },
  });
  if (initialized.value?.error) throw new Error('MCP initialize failed');
  const session = initialized.response.headers.get('mcp-session-id');
  const sessionHeaders = {
    ...(session ? { 'mcp-session-id': session } : {}),
    'mcp-protocol-version': initialized.value?.result?.protocolVersion ?? '2025-11-25',
  };
  await jsonPost(endpoint, { jsonrpc: '2.0', method: 'notifications/initialized' }, sessionHeaders);
  const called = await jsonPost(endpoint, {
    jsonrpc: '2.0',
    id: 'nexus-diff-call',
    method: 'tools/call',
    params: { name: 'csv_diff', arguments: input },
  }, sessionHeaders);
  return validateDiff(unwrapMcp(called.value));
}

export async function runA2a(base, input) {
  const { value } = await jsonPost(new URL('a2a', base), {
    jsonrpc: '2.0',
    id: 'nexus-diff-a2a',
    method: 'message/send',
    params: {
      message: {
        kind: 'message',
        role: 'user',
        messageId: 'nexus-csv-diff-sample',
        parts: [{ kind: 'text', text: `diff:${JSON.stringify(input)}` }],
      },
    },
  });
  return validateDiff(unwrapA2a(value));
}

export async function runAll(baseValue) {
  const publicDemo = baseValue === '--public-demo';
  const base = publicDemo ? new URL(PUBLIC_DEMO_ORIGIN) : loopbackBase(baseValue);
  const input = publicDemo ? PUBLIC_DEMO_INPUT : await loadInput();
  await runRest(base, input);
  console.log('NEXUS_CSV_DIFF REST PASS');
  await runMcp(base, input);
  console.log('NEXUS_CSV_DIFF MCP PASS');
  await runA2a(base, input);
  console.log('NEXUS_CSV_DIFF A2A PASS');
}

const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === entry) {
  const base = process.argv[2];
  if (!base) {
    console.error('Usage: node examples/csv-diff/check.mjs --public-demo | http://127.0.0.1:PORT');
    process.exitCode = 2;
  } else {
    runAll(base).catch((error) => {
      console.error(`NEXUS_CSV_DIFF FAIL: ${error.message}`);
      process.exitCode = 1;
    });
  }
}
