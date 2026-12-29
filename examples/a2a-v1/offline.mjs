// Reuse the real request builder and response validator. Recompute each answer
// from the request CSVs with the local Stock Watch engine, never from expected.
import {runDemo} from './check.mjs';
import {inspect, compare} from '../stock-watch/core.mjs';
import {isEntry} from '../stock-watch/files.mjs';

export async function replay() {
  const endpoint = 'https://www.nexusagent.link/a2a/v1';
  let count = 0;
  const outcome = await runDemo(async (url, options) => {
    count++;
    if (options.redirect !== 'error' || options.credentials !== 'omit') throw new Error();
    if (count === 1 && url === endpoint + '/.well-known/agent-card.json' &&
        !options.body && (options.method ?? 'GET') === 'GET') {
      return Response.json({
        supportedInterfaces:[{url:endpoint,protocolVersion:'1.0',protocolBinding:'JSONRPC'}],
        skills:[{id:'csv_reconcile'}],
      });
    }
    if (count > 3 || url !== endpoint || options.method !== 'POST' ||
        options.headers['X-Nexus-Mode'] !== 'demo' || options.headers['A2A-Version'] !== '1.0')
      throw new Error();
    const rpc = JSON.parse(options.body);
    const message = rpc.params.message;
    if (rpc.method !== 'SendMessage' || rpc.jsonrpc !== '2.0' || rpc.id !== message.messageId ||
        message.role !== 'ROLE_USER' || message.parts.length !== 1) throw new Error();
    const {text} = message.parts[0];
    if (!text.startsWith('reconcile:')) throw new Error();
    const input = JSON.parse(text.slice('reconcile:'.length));
    const read = csv => inspect(csv, input.key, input.measure);
    const computed = compare(read(input.before), read(input.after), input);
    return Response.json({id:rpc.id, jsonrpc:'2.0', result:{
      message:{role:'ROLE_AGENT',parts:[{text:JSON.stringify(computed)}]},
    }});
  });
  if (!outcome.ok || count !== 3) throw new Error('Offline contract failed');
  return {mode:'offline', synthetic:true, results:outcome.results};
}

if (isEntry(import.meta.url)) {
  try {
    if (process.argv.length !== 2) throw new Error();
    console.log(JSON.stringify(await replay()));
  } catch {
    console.error('Offline replay stopped. No live request was made.');
    process.exitCode = 1;
  }
}
