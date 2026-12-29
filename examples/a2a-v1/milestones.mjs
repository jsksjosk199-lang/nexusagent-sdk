// Observe the existing fetch. No custom dispatcher, extra lookup, preflight or retry.
// Intended for the single-purpose CLI. Socket milestones are contextual hints,
// never proof that a particular host received a request.
import {AsyncLocalStorage} from 'node:async_hooks';
import {channel} from 'node:diagnostics_channel';

const active = new AsyncLocalStorage();

export async function observeFetch(send, progress) {
  const token = {};
  const cleanup = [];
  let request, socket, ambiguous = false, writing = false;
  function listen(name, callback) {
    const topic = channel(name);
    // Diagnostics channel handlers must never throw into the transport.
    const handler = message => {
      try { callback(message); } catch { ambiguous = true; }
    };
    topic.subscribe(handler);
    cleanup.push(() => topic.unsubscribe(handler));
  }
  function once(name, label) {
    const listener = err => {
      if (name === 'lookup' && err) return;
      if (!ambiguous && !writing) progress.lastObserved = label;
    };
    const source = socket;
    source.once(name, listener);
    cleanup.push(() => source.off(name, listener));
  }
  try {
    listen('undici:request:create', event => {
      if (active.getStore() !== token) return;
      if (request) ambiguous = true;
      else request = event.request;
    });
    listen('net.client.socket', event => {
      if (active.getStore() !== token || !request || writing) return;
      if (socket) { ambiguous = true; return; }
      socket = event.socket;
      progress.lastObserved = 'socket-created';
      once('lookup', 'lookup-complete');
      once('connect', 'tcp-connected');
      once('secureConnect', 'tls-ready');
    });
    listen('undici:client:sendHeaders', event => {
      if (request && event.request === request) {
        writing = true;
        progress.lastObserved = 'writing-headers';
      }
    });
    listen('undici:request:headers', event => {
      if (request && event.request === request) {
        writing = true;
        progress.lastObserved = 'response-headers';
      }
    });
    const response = await active.run(token, send);
    progress.lastObserved = 'response-headers';
    return response;
  } catch (error) {
    if (ambiguous) progress.lastObserved = 'unknown';
    throw error;
  } finally {
    for (const remove of cleanup.reverse()) remove();
  }
}
