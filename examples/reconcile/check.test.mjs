import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { DEMO_INPUT, EXPECTED_RESULT, runAll, validateReconcile } from './check.mjs';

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

function assertInput(value) {
  assert.deepEqual(value, DEMO_INPUT);
  assert.deepEqual(Object.keys(value), [
    'before', 'after', 'key', 'measure', 'max_gross', 'max_removed',
  ]);
}

before(async () => {
  server = createServer(async (request, response) => {
    try {
      const value = await body(request);
      if (request.url === '/v1/reconcile') {
        observed.push('REST');
        assertInput(value);
        return reply(response, EXPECTED_RESULT);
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
        observed.push('MCP csv_reconcile');
        assert.equal(request.headers['mcp-session-id'], 'local-test-session');
        assert.equal(request.headers['mcp-protocol-version'], '2025-11-25');
        assert.equal(value.params.name, 'csv_reconcile');
        assertInput(value.params.arguments);
        return reply(response, {
          jsonrpc: '2.0',
          id: value.id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(EXPECTED_RESULT) }],
            structuredContent: EXPECTED_RESULT,
            isError: false,
          },
        });
      }
      if (request.url === '/a2a') {
        observed.push('A2A');
        assert.equal(value.method, 'message/send');
        const text = value.params.message.parts[0].text;
        assert.ok(text.startsWith('reconcile:'));
        assertInput(JSON.parse(text.slice('reconcile:'.length)));
        return reply(response, {
          jsonrpc: '2.0',
          id: value.id,
          result: {
            kind: 'message',
            role: 'agent',
            messageId: 'local-response',
            parts: [{ kind: 'text', text: JSON.stringify(EXPECTED_RESULT) }],
          },
        });
      }
      return reply(response, { error: 'not found' }, 404);
    } catch (error) {
      return reply(response, { error: error.message }, 500);
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test('checks the fixed synthetic reconciliation through REST, MCP and A2A', async () => {
  await runAll(origin);
  assert.deepEqual(observed, [
    'REST', 'MCP initialize', 'MCP initialized', 'MCP csv_reconcile', 'A2A',
  ]);
});

test('validates the exact decision and aggregate contract', () => {
  assert.equal(Object.isFrozen(DEMO_INPUT), true);
  assert.equal(Object.isFrozen(EXPECTED_RESULT), true);
  assert.equal(validateReconcile(structuredClone(EXPECTED_RESULT)).decision, 'review');
  assert.throws(
    () => validateReconcile({ ...structuredClone(EXPECTED_RESULT), gross: '69' }),
    /did not match/,
  );
  assert.throws(
    () => validateReconcile({ ...structuredClone(EXPECTED_RESULT), extra: true }),
    /Unexpected result fields/,
  );
});

test('refuses non-loopback targets before sending a request', async () => {
  await assert.rejects(() => runAll('https://www.nexusagent.link'), /Refusing non-loopback target/);
});

test('public demo sends only the immutable fixture to the fixed HTTPS origin', async (context) => {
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

    if (url.pathname === '/v1/reconcile') {
      assertInput(value);
      return mockedResponse(EXPECTED_RESULT);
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
      assert.equal(value.params.name, 'csv_reconcile');
      assertInput(value.params.arguments);
      return mockedResponse({
        jsonrpc: '2.0',
        id: value.id,
        result: { structuredContent: EXPECTED_RESULT, isError: false },
      });
    }
    if (url.pathname === '/a2a') {
      const text = value.params.message.parts[0].text;
      assert.ok(text.startsWith('reconcile:'));
      assertInput(JSON.parse(text.slice('reconcile:'.length)));
      return mockedResponse({
        jsonrpc: '2.0',
        id: value.id,
        result: {
          kind: 'message',
          role: 'agent',
          messageId: 'mocked-public-response',
          parts: [{ kind: 'text', text: JSON.stringify(EXPECTED_RESULT) }],
        },
      });
    }
    throw new Error(`Unexpected mocked public-demo request: ${url.pathname}`);
  });

  await runAll('--public-demo');
  assert.deepEqual(calls, [
    '/v1/reconcile:REST',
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
