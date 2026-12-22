import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { PUBLIC_DEMO_INPUT, runAll } from './check.mjs';

const expected = {
  version: 1,
  before_rows: 4,
  after_rows: 4,
  added: 1,
  removed: 1,
  changed: 1,
  unchanged: 2,
  changes: [
    { kind: 'changed', before_row: 2, after_row: 2, columns: [3] },
    { kind: 'added', before_row: null, after_row: 3, columns: [] },
    { kind: 'removed', before_row: 3, after_row: null, columns: [] },
  ],
  truncated: false,
};

const observed = [];
let server;
let origin;

function reply(response, value, status = 200, headers = {}) {
  response.writeHead(status, { 'content-type': 'application/json', ...headers });
  response.end(value === null ? '' : JSON.stringify(value));
}

async function body(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

before(async () => {
  server = createServer(async (request, response) => {
    try {
      const value = await body(request);
      if (request.url === '/v1/diff') {
        observed.push('REST');
        assertInput(value);
        return reply(response, expected);
      }
      if (request.url === '/mcp' && value.method === 'initialize') {
        observed.push('MCP initialize');
        return reply(response, {
          jsonrpc: '2.0',
          id: value.id,
          result: {
            protocolVersion: '2025-11-25',
            capabilities: { tools: {} },
            serverInfo: { name: 'local-nexus-test', version: '1.0.0' },
          },
        }, 200, { 'mcp-session-id': 'local-test-session' });
      }
      if (request.url === '/mcp' && value.method === 'notifications/initialized') {
        observed.push('MCP initialized');
        assert.equal(request.headers['mcp-protocol-version'], '2025-11-25');
        return reply(response, null, 202);
      }
      if (request.url === '/mcp' && value.method === 'tools/call') {
        observed.push('MCP csv_diff');
        assert.equal(request.headers['mcp-session-id'], 'local-test-session');
        assert.equal(request.headers['mcp-protocol-version'], '2025-11-25');
        assert.equal(value.params.name, 'csv_diff');
        assertInput(value.params.arguments);
        return reply(response, {
          jsonrpc: '2.0',
          id: value.id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(expected) }],
            structuredContent: expected,
            isError: false,
          },
        });
      }
      if (request.url === '/a2a') {
        observed.push('A2A');
        assert.equal(value.method, 'message/send');
        const text = value.params.message.parts[0].text;
        assert.ok(text.startsWith('diff:'));
        assertInput(JSON.parse(text.slice(5)));
        return reply(response, {
          jsonrpc: '2.0',
          id: value.id,
          result: {
            kind: 'message',
            role: 'agent',
            messageId: 'local-response',
            parts: [{ kind: 'text', text: JSON.stringify(expected) }],
          },
        });
      }
      reply(response, { error: 'not found' }, 404);
    } catch (error) {
      reply(response, { error: error.message }, 500);
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

function assertInput(value) {
  assert.deepEqual(Object.keys(value).sort(), ['after', 'before', 'key']);
  assert.equal(value.key, 'id');
  assert.match(value.before, /^id,item,stock\n/);
  assert.match(value.after, /^stock,id,item\n/);
  assert.equal(Buffer.byteLength(value.before, 'utf8'), 59);
  assert.equal(Buffer.byteLength(value.after, 'utf8'), 59);
}

test('checks the same synthetic diff through REST, MCP and A2A', async () => {
  await runAll(origin);
  assert.deepEqual(observed, ['REST', 'MCP initialize', 'MCP initialized', 'MCP csv_diff', 'A2A']);
});

test('refuses a non-loopback target before sending a request', async () => {
  await assert.rejects(() => runAll('https://www.nexusagent.link'), /Refusing non-loopback target/);
});

test('public demo uses only the fixed HTTPS origin and immutable inline fixtures', async (context) => {
  assert.equal(Object.isFrozen(PUBLIC_DEMO_INPUT), true);
  assert.deepEqual(PUBLIC_DEMO_INPUT, {
    before: 'id,item,stock\n001,Lamp,2\n002,Desk,1\n003,Chair,4\n005,Shelf,7',
    after: 'stock,id,item\n2,001,Lamp\n5,002,Desk\n3,004,Stool\n7,005,Shelf',
    key: 'id',
  });

  const calls = [];
  context.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    assert.equal(url.origin, 'https://www.nexusagent.link');
    assert.equal(url.username, '');
    assert.equal(url.password, '');
    assert.equal(url.search, '');
    assert.equal(url.hash, '');
    assert.equal(options.redirect, 'error');
    const value = JSON.parse(options.body);
    calls.push(`${url.pathname}:${value.method ?? 'REST'}`);

    if (url.pathname === '/v1/diff') {
      assert.deepEqual(value, PUBLIC_DEMO_INPUT);
      return mockedResponse(expected);
    }
    if (url.pathname === '/mcp' && value.method === 'initialize') {
      return mockedResponse({
        jsonrpc: '2.0',
        id: value.id,
        result: {
          protocolVersion: '2025-11-25',
          capabilities: { tools: {} },
          serverInfo: { name: 'mocked-public-nexus', version: '1.0.0' },
        },
      }, 200, { 'mcp-session-id': 'mocked-public-session' });
    }
    if (url.pathname === '/mcp' && value.method === 'notifications/initialized') {
      return mockedResponse(null, 202);
    }
    if (url.pathname === '/mcp' && value.method === 'tools/call') {
      assert.equal(value.params.name, 'csv_diff');
      assert.deepEqual(value.params.arguments, PUBLIC_DEMO_INPUT);
      return mockedResponse({
        jsonrpc: '2.0',
        id: value.id,
        result: { structuredContent: expected, isError: false },
      });
    }
    if (url.pathname === '/a2a') {
      const text = value.params.message.parts[0].text;
      assert.ok(text.startsWith('diff:'));
      assert.deepEqual(JSON.parse(text.slice(5)), PUBLIC_DEMO_INPUT);
      return mockedResponse({
        jsonrpc: '2.0',
        id: value.id,
        result: {
          kind: 'message',
          role: 'agent',
          messageId: 'mocked-public-response',
          parts: [{ kind: 'text', text: JSON.stringify(expected) }],
        },
      });
    }
    throw new Error(`Unexpected mocked public-demo request: ${url.pathname}`);
  });

  await runAll('--public-demo');
  assert.deepEqual(calls, [
    '/v1/diff:REST',
    '/mcp:initialize',
    '/mcp:notifications/initialized',
    '/mcp:tools/call',
    '/a2a:message/send',
  ]);
});

function mockedResponse(value, status = 200, headers = {}) {
  return new Response(value === null ? null : JSON.stringify(value), {
    status,
    headers: value === null ? headers : { 'content-type': 'application/json', ...headers },
  });
}
