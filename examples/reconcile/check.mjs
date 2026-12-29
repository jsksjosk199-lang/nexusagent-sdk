import { boundedText, discard, parseJson } from '../../js/response.js';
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
  reasons: Object.freeze(['gross_limit', 'removed_limit']),
  rules: Object.freeze({ max_gross: '10', max_removed: 0 }),
});

function loopbackBase(value) {
  const url = new URL(value);
  if (url.username || url.password || url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
    throw new Error('Refusing non-loopback target; start a local service and pass http://127.0.0.1:PORT');
  }
  url.pathname = '/';
  url.search = '';
  url.hash = '';
  return url;
}

async function jsonPost(url, body, headers = {}) {
  if (url.protocol === 'https:' && process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0')
    throw new Error('TLS verification required');
  let response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(20000), method: 'POST', redirect: 'error',
      credentials: 'omit', cache: 'no-store',
      headers: { accept: 'application/json, text/event-stream', 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Transport failed');
  }
  const notification = body.method === 'notifications/initialized';
  if (response.redirected || response.status !== (notification ? 202 : 200)) {
    discard(response.body);
    throw new Error('Unexpected HTTP status ' + response.status);
  }
  if (notification && !response.body) return { response, value: null };
  let text;
  try { text = await boundedText(response); }
  catch { throw new Error('Unreadable or oversized response'); }
  if (notification) {
    if (text.trim()) throw new Error('Expected empty notification acknowledgement');
    return { response, value: null };
  }
  const mediaType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const sse = mediaType === 'text/event-stream';
  if (sse && url.pathname !== '/mcp') throw new Error('Unexpected event stream');
  if (!sse && mediaType !== 'application/json') throw new Error('Expected JSON');
  const value = sse ? singleReply(text, body.id) : parseJson(text);
  if (body.jsonrpc && (value?.jsonrpc !== '2.0' || value.id !== body.id ||
      Object.hasOwn(value, 'error') || !value.result || typeof value.result !== 'object' ||
      Array.isArray(value.result) || Object.hasOwn(value, 'method'))) throw new Error('Invalid RPC reply');
  return { response, value };
}

// Each event has its own data field(s). Accept one matching RPC response only.
// Log/progress notifications cannot substitute for a result.
function singleReply(text, id) {
  let reply;
  for (const event of text.replace(/\r\n?/g, '\n').split(/\n\n+/)) {
    const data = event.split('\n').filter(line => line === 'data' || line.startsWith('data:'))
      .map(line => line.slice(5).replace(/^ /, '')).join('\n');
    if (!data.trim() || data === '[DONE]') continue;
    const item = parseJson(data);
    if (item?.jsonrpc === '2.0' && typeof item.method === 'string' &&
        !Object.hasOwn(item, 'id') && !Object.hasOwn(item, 'result') && !Object.hasOwn(item, 'error')) continue;
    if (item?.id !== id || reply) throw new Error('Ambiguous RPC stream');
    reply = item;
  }
  if (!reply) throw new Error('Missing RPC response');
  return reply;
}

function unwrapMcp(rpc) {
  const result = rpc.result;
  if (Object.hasOwn(result,'isError') && result.isError !== false) throw new Error('MCP tool error');
  if (Object.hasOwn(result,'structuredContent')) {
    // Machine content is authoritative, but a second JSON report cannot contradict it.
    if (Array.isArray(result.content)) {
      for (const part of result.content) {
        if (part?.type === 'text' && typeof part.text === 'string' && part.text.trimStart().startsWith('{'))
          validateReconcile(parseJson(part.text));
      }
    }
    return result.structuredContent;
  }
  const parts = result.content;
  if (!Array.isArray(parts) || parts.length !== 1 || parts[0]?.type !== 'text' ||
      typeof parts[0].text !== 'string') throw new Error('Expected one MCP text result');
  return parseJson(parts[0].text);
}

function unwrapA2a(rpc) {
  const result = rpc.result;
  if (Object.hasOwn(result,'status') && result.status?.state !== 'completed') throw new Error('Incomplete A2A task');
  if (result.artifacts && (!Array.isArray(result.artifacts) || result.artifacts.length > 1))
    throw new Error('Ambiguous A2A artifacts');
  const candidates = [result.parts, result.status?.message?.parts, result.artifacts?.[0]?.parts]
    .filter(parts => parts !== undefined);
  const [parts] = candidates;
  if (candidates.length !== 1 || !Array.isArray(parts) || parts.length !== 1 ||
      (parts[0]?.kind !== 'text' && parts[0]?.type !== 'text') || typeof parts[0].text !== 'string')
    throw new Error('Expected one A2A text result');
  if (result.parts && result.role !== 'agent') throw new Error('Expected A2A agent message');
  if (result.status?.message && result.status.message.role !== 'agent') throw new Error('Expected A2A agent status');
  return parseJson(parts[0].text);
}

export function validateReconcile(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Reconciliation result must be an object');
  }
  const actualKeys = Object.keys(value).sort();
  const expectedKeys = Object.keys(EXPECTED_RESULT).sort();
  if (JSON.stringify(actualKeys) !== JSON.stringify(expectedKeys)) {
    throw new Error('Unexpected result fields');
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
  if (initialized.value.result.protocolVersion !== '2025-11-25') throw new Error('Unsupported MCP version');
  const session = initialized.response.headers.get('mcp-session-id');
  if (session !== null && !/^[!-~]{1,1024}$/.test(session)) throw new Error('Invalid session header');
  const sessionHeaders = {
    ...(session ? { 'mcp-session-id': session } : {}),
    'mcp-protocol-version': '2025-11-25',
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
  if (!base || process.argv.length !== 3) {
    console.error('Usage: node examples/reconcile/check.mjs --public-demo | http://127.0.0.1:PORT');
    process.exitCode = 2;
  } else {
    runAll(base).catch(() => {
      console.error('NEXUS_RECONCILE FAIL. Keep the report on hold.');
      process.exitCode = 1;
    });
  }
}
