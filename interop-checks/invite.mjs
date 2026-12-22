import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const site = 'https://www.nexusagent.link';
const csv = 'city,sales\nMostar,5\nMostar,5\nNairobi,10';
const idPattern = /^nxr_[0-9a-f]{32}$/;
let origin = site;

// The only destinations are fixed in this file. Never follow a URL from a tool result.
function request(path, {method = 'GET', headers, body, signal} = {}) {
  const h = new Headers(headers);
  assert(!h.has('authorization') && !h.has('cookie'));
  h.set('User-Agent', 'NEXUS-Synthetic-Invite/1.0');
  const timeout = AbortSignal.timeout(10000);
  return fetch(origin + path, {
    method, headers:h, body, redirect:'error', credentials:'omit',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout
  });
}

async function mcpFetch(input, init) {
  const req = new Request(input, init);
  assert.equal(req.url, site + '/mcp');
  return request('/mcp', {
    method:req.method, headers:req.headers, signal:req.signal,
    body:req.body ? await req.text() : undefined
  });
}

function validate(invite) {
  const {id} = invite;
  assert.match(id, idPattern);
  assert.equal(invite.purpose, 'test');
  assert.equal(invite.tool, 'csv_report');
  assert.deepEqual(invite.sample, {csv});
  for (const field of ['title', 'expected']) {
    assert(typeof invite[field] === 'string' && invite[field].trim());
  }
  assert.match(invite.expires_at, /^\d{4}-\d{2}-\d{2}T/);
  assert(Date.parse(invite.expires_at) > Date.now());
  assert.equal(invite.href, site + '/invite#' + id);
  assert.equal(invite.mcp, site + '/mcp?invite=' + id);
  assert.equal(invite.a2a, site + '/a2a?invite=' + id);
  assert.equal(invite.rest, site + '/v1/run?invite=' + id);
  return id;
}

async function createInvite() {
  const client = new Client({name:'nexus-synthetic-invite', version:'1.0.0'}, {capabilities:{}});
  const transport = new StreamableHTTPClientTransport(new URL(site + '/mcp'), {fetch:mcpFetch});
  try {
    await client.connect(transport);
    const result = await client.callTool({
      name:'create_invite', arguments:{tool:'csv_report', purpose:'test'}
    });
    assert(!result.isError && result.content[0].type === 'text');
    return validate(JSON.parse(result.content[0].text));
  } finally {
    await client.close();
  }
}

async function checkInvite(id, used) {
  assert.match(id, idPattern);
  const response = await request('/v1/invites/' + id);
  assert.equal(response.status, 200);
  const invite = await response.json();
  assert.equal(validate(invite), id);
  assert.equal(invite.used, used);
}

async function receive(id) {
  await checkInvite(id, false);
  const rpcId = randomUUID();
  const message = {
    kind:'message', messageId:randomUUID(), role:'user',
    parts:[{kind:'text', text:'csv:' + csv}]
  };
  const response = await request('/a2a?invite=' + id, {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0', id:rpcId, method:'message/send', params:{message}})
  });
  assert.equal(response.status, 200);
  const rpc = await response.json();
  assert.equal(rpc.jsonrpc, '2.0');
  assert.equal(rpc.id, rpcId);
  assert(!('error' in rpc));
  assert.equal(rpc.result.role, 'agent');
  assert.equal(rpc.result.kind, 'message');
  assert.equal(rpc.result.parts.length, 1);
  assert.equal(rpc.result.parts[0].kind, 'text');
  const report = JSON.parse(rpc.result.parts[0].text);
  assert.equal(report.workflow, 'csv_report');
  assert.equal(report.verified, true);
  assert.equal(report.input_rows, 3);
  assert.equal(report.unique_rows, 2);
  assert.equal(report.duplicates_removed, 1);
  assert.deepEqual(report.columns.map(c => c.name), ['city', 'sales']);
  assert.equal(report.columns[1].sum, 15);
  assert.equal(report.cost.amount_cents, 0);
  assert(report.workers.analysis && report.workers.verification);
  assert.notEqual(report.workers.analysis, report.workers.verification);
}

async function handoff(id, port) {
  // Only the validated identifier crosses the IPC channel. Keep it out of argv and logs.
  const args = port ? ['--recipient', String(port)] : ['--recipient'];
  const proxy = !port && process.execArgv.includes('--use-env-proxy');
  const env = {};
  if (proxy) {
    for (const key of ['HTTPS_PROXY','https_proxy','NO_PROXY','no_proxy','NODE_EXTRA_CA_CERTS']) {
      if (process.env[key]) env[key] = process.env[key];
    }
  }
  const child = fork(new URL(import.meta.url), args, {
    env, execArgv:proxy ? ['--use-env-proxy'] : [], stdio:['ignore','ignore','ignore','ipc'], timeout:30000
  });
  const exited = once(child, 'exit');
  child.send(id);
  const [code] = await exited;
  assert.equal(code, 0);
}

const args = process.argv.slice(2);
const recipient = args[0] === '--recipient' && process.send !== undefined;
let app;
let step = 'START';
try {
  if (recipient) {
    if (args.length > 1) {
      assert.match(args[1], /^[1-9]\d{0,4}$/);
      assert(Number(args[1]) <= 65535);
      origin = 'http://127.0.0.1:' + args[1];
    }
    const [id] = await once(process, 'message');
    process.disconnect();
    await receive(id);
  } else {
    assert(args.length === 0 || (args.length === 1 && args[0] === '--local'));
    if (args[0] === '--local') {
      const {createWeb} = await import('../services/web.mjs');
      const {createMemoryInvites} = await import('../services/public-agent/invites.mjs');
      console.info = () => {};
      app = createWeb({}, undefined, createMemoryInvites());
      app.listen(0, '127.0.0.1');
      await once(app, 'listening');
      origin = 'http://127.0.0.1:' + app.address().port;
    }
    step = 'MCP_CREATE';
    const id = await createInvite();
    console.log('NEXUS_INVITE MCP_CREATE PASS');
    step = 'A2A_RECIPIENT';
    await handoff(id, app?.address().port);
    console.log('NEXUS_INVITE A2A_RECIPIENT PASS');
    step = 'USED';
    await checkInvite(id, true);
    console.log('NEXUS_INVITE USED PASS');
  }
} catch {
  if (!recipient) console.error('NEXUS_INVITE ' + step + ' FAIL');
  process.exitCode = 1;
} finally {
  app?.close();
}
