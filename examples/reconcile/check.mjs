import { pathToFileURL } from 'node:url';

const PUBLIC_DEMO_ORIGIN = 'https://www.nexusagent.link/';

export const DEMO_INPUT = Object.freeze({
  before: 'sku,stock\nA12,40\nB07,30\nC05,20\nK11,10',
  after: 'stock,sku\n10,K11\n45,B07\n25,A12\n20,D09',
  key: 'sku',
  measure: 'stock',
  max_gross: '10',
  max_removed: 0,
});

export const EXPECTED_RESULT = Object.freeze({
  version: 1,
  before_rows: 4,
  after_rows: 4,
  added: 1,
  removed: 1,
  changed: 2,
  unchanged: 1,
  before_total: '100',
  after_total: '100',
  net: '0',
  gross: '70',
  offset: '35',
  gains: '35',
  losses: '35',
  added_delta: '20',
  removed_delta: '-20',
  matched_delta: '0',
  balanced: true,
  decision: 'review',
  reasons: ['gross_limit', 'removed_limit'],
  rules: { max_gross: '10', max_removed: 0 },
});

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
    signal: AbortSignal.timeout(20000),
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
  if (result?.isError) throw new Error('csv_reconcile returned an MCP tool error');
  if (result?.structuredContent) return result.structuredContent;
  const text = result?.content?.find((part) => part.type === 'text')?.text;
  if (typeof text !== 'string') throw new Error('MCP csv_reconcile returned no structured or text result');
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

export function validateReconcile(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Reconciliation result must be an object');
  }
  const actualKeys = Object.keys(value).sort();
  const expectedKeys = Object.keys(EXPECTED_RESULT).sort();
  if (JSON.stringify(actualKeys) !== JSON.stringify(expectedKeys)) {
    throw new Error(`Unexpected result fields: ${actualKeys.join(', ')}`);
  }
  if (JSON.stringify(stable(value)) !== JSON.stringify(stable(EXPECTED_RESULT))) {
    throw new Error('Reconciliation result did not match the fixed synthetic example');
  }
  return value;
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
}

export async function runRest(base, input = DEMO_INPUT) {
  const { value } = await jsonPost(new URL('v1/reconcile', base), input);
  return validateReconcile(value);
}

export async function runMcp(base, input = DEMO_INPUT) {
  const endpoint = new URL('mcp', base);
  const initialized = await jsonPost(endpoint, {
    jsonrpc: '2.0',
    id: 'nexus-reconcile-init',
    method: 'initialize',
    params: {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'nexus-reconcile-example', version: '1.0.0' },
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
    id: 'nexus-reconcile-call',
    method: 'tools/call',
    params: { name: 'csv_reconcile', arguments: input },
  }, sessionHeaders);
  return validateReconcile(unwrapMcp(called.value));
}

export async function runA2a(base, input = DEMO_INPUT) {
  const { value } = await jsonPost(new URL('a2a', base), {
    jsonrpc: '2.0',
    id: 'nexus-reconcile-a2a',
    method: 'message/send',
    params: {
      message: {
        kind: 'message',
        role: 'user',
        messageId: 'nexus-reconcile-sample',
        parts: [{ kind: 'text', text: `reconcile:${JSON.stringify(input)}` }],
      },
    },
  });
  return validateReconcile(unwrapA2a(value));
}

export async function runAll(baseValue) {
  const base = baseValue === '--public-demo' ? new URL(PUBLIC_DEMO_ORIGIN) : loopbackBase(baseValue);
  await runRest(base);
  console.log('NEXUS_RECONCILE REST PASS');
  await runMcp(base);
  console.log('NEXUS_RECONCILE MCP PASS');
  await runA2a(base);
  console.log('NEXUS_RECONCILE A2A PASS');
}

const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === entry) {
  const base = process.argv[2];
  if (!base) {
    console.error('Usage: node examples/reconcile/check.mjs --public-demo | http://127.0.0.1:PORT');
    process.exitCode = 2;
  } else {
    runAll(base).catch((error) => {
      console.error(`NEXUS_RECONCILE FAIL: ${error.message}`);
      process.exitCode = 1;
    });
  }
}
