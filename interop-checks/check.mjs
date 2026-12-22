import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {ClientFactory, DefaultAgentCardResolver, JsonRpcTransportFactory} from '@a2a-js/sdk/client';
import {Role} from '@a2a-js/sdk';

const site = 'https://www.nexusagent.link';
const urls = new Set(['/mcp', '/.well-known/agent-card.json', '/a2a']);
const csv = 'group,units\nsampleA,4\nsampleB,11\nsampleB,11';
const text = 'sampleA\nsampleB\nsampleB';
const objective = 'Analyze CSV and generate a report';
const tools = ['plan', 'clean', 'csv_report'];
const local = process.argv.includes('--local');
let origin = site;
let app;

async function request(input, init) {
  const url = new URL(input instanceof Request ? input.url : input);
  assert.equal(url.origin, site);
  assert(urls.has(url.pathname));
  assert(!url.username && !url.password && !url.search && !url.hash);
  const req = new Request(input, init);
  assert(!req.headers.has('authorization') && !req.headers.has('cookie'));
  const headers = new Headers(req.headers);
  headers.set('User-Agent', 'NEXUS-Synthetic-Interop/1.0');
  return fetch(origin + url.pathname, {
    method: req.method, headers, redirect: 'error', credentials: 'omit',
    body: req.body ? await req.text() : undefined,
    signal: AbortSignal.any([req.signal, AbortSignal.timeout(10000)])
  });
}

function validate(tool, data, compact=false) {
  if (tool === 'clean') {
    assert.equal(data.removed, 1);
    assert.equal(data.text, 'sampleA\nsampleB');
  } else if (tool === 'plan') {
    assert.equal(data.supported, true);
    assert(data.subtasks.some(s => s.capability === 'analyze_stats'));
  } else {
    assert.equal(data.verified, true);
    assert.equal(data.columns[1].sum, 15);
    assert.equal(data.unique_rows, 2);
    assert.equal('mean' in data.columns[1], !compact);
    assert.equal('steps' in data, !compact);
    assert.equal(data.duplicates_removed, 1);
    assert.equal(data.cost.amount_cents, 0);
    assert.notEqual(data.workers.analysis, data.workers.verification);
  }
}
let step = 'START';
const pass = () => console.log('NEXUS_INTEROP ' + step + ' PASS');
async function mcp() {
  step = 'MCP_INITIALIZE';
  const client = new Client({name:'nexus-synthetic-interop', version:'1.0.0'}, {capabilities:{}});
  const transport = new StreamableHTTPClientTransport(new URL(site + '/mcp'), {fetch: request});
  try {
    await client.connect(transport);
    assert(client.getServerCapabilities()?.tools);
    pass();
    step = 'MCP_LIST';
    const list = await client.listTools();
    for (const tool of tools) assert(list.tools.some(t => t.name === tool));
    pass();
    for (const [name, args] of [['plan',{text:objective}], ['clean',{text}], ['csv_report',{csv}], ['csv_report',{csv,compact:true}]]) {
      step = 'MCP_' + name.toUpperCase() + (args.compact ? '_COMPACT' : '');
      const out = await client.callTool({name, arguments:args});
      assert(!out.isError && out.content[0].type === 'text');
      validate(name, JSON.parse(out.content[0].text), args.compact);
      pass();
    }
  } finally {
    await client.close();
  }
}
async function a2a() {
  step = 'A2A_CARD';
  const options = {fetchImpl: request, legacyCompat: {enabled:true}};
  const cardResolver = new DefaultAgentCardResolver(options);
  const factory = new ClientFactory({cardResolver, transports:[new JsonRpcTransportFactory(options)]});
  const client = await factory.createFromUrl(site, '/.well-known/agent-card.json');
  pass();
  for (const [name, value, compact] of [['plan',objective], ['clean','clean:'+text], ['csv_report','csv:'+csv], ['csv_report','csv-compact:'+csv,true]]) {
    step = 'A2A_' + name.toUpperCase() + (compact ? '_COMPACT' : '');
    const out = await client.sendMessage({message:{
      role:Role.ROLE_USER, messageId:randomUUID(), parts:[{content:{$case:'text',value}}],
      contextId:'', taskId:'', extensions:[], referenceTaskIds:[]
    }});
    assert.equal(out.role, Role.ROLE_AGENT);
    assert.equal(out.parts[0].content.$case, 'text');
    validate(name, JSON.parse(out.parts[0].content.value), compact);
    pass();
  }
}
try {
  if (local) {
    const {createWeb} = await import('../services/web.mjs');
    // Local service access logs are redundant with the test markers.
    console.info = () => {};
    app = createWeb({});
    await new Promise((ok, fail) => app.on('error',fail).listen(0,'127.0.0.1',ok));
    origin = 'http://127.0.0.1:' + app.address().port;
  }
  for (const fn of [mcp,a2a]) {
    try { await fn(); }
    catch {
      console.log('NEXUS_INTEROP ' + step + ' FAIL');
      process.exitCode = 1;
    }
  }
} finally {
  app?.close();
}
