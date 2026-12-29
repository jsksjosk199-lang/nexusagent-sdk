import test from 'node:test';
import assert from 'node:assert/strict';
import { clean, plan, runCsv } from '../js/index.js';

const sample = 'city,revenue\n"Mostar",42\nNairobi,28';
for (const [func, path, key, value] of [
  [clean, 'clean', 'text', 'a\na\nb'],
  [plan, 'plan', 'objective', 'Clean CSV and analyze totals.'],
  [runCsv, 'run', 'csv', sample],
  [runCsv, 'run', 'csv', 'x\n' + '€'.repeat(2730)]
]) {
  test(path + ' posts ' + value.length + ' units and returns the JSON response', async t => {
    const mock = t.mock.method(globalThis, 'fetch', async (url, init) => {
      assert.equal(url, 'https://www.nexusagent.link/v1/' + path);
      assert.equal(init.method, 'POST');
      assert.equal(init.headers['Content-Type'], 'application/json');
      assert.deepEqual(JSON.parse(init.body), { [key]: value });
      assert.equal(init.redirect, 'error');
      assert.ok(init.signal instanceof AbortSignal);
      return Response.json({verified: true});
    });
    assert.deepEqual(await func(value), {verified: true});
    assert.equal(mock.mock.callCount(), 1);
  });
}

test('invalid data is rejected before any network request', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async () => {throw Error('network')});
  for (const value of ['  ', 'x\0', '\ud800', 'x'.repeat(8193), '€'.repeat(2731), '"'.repeat(8192)]) {
    await assert.rejects(runCsv(value), RangeError);
  }
  await assert.rejects(runCsv({csv: sample}), TypeError);
  await assert.rejects(plan('a'.repeat(1001)), RangeError);
  await assert.rejects(clean('😃'.repeat(2049)), RangeError);
  assert.equal(mock.mock.callCount(), 0);
});

test('does not retry errors or include response text in the exception', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async () => ({status: 429, json: () => ({error: sample})}));
  await assert.rejects(runCsv(sample), {message: 'NEXUS HTTP 429'});
  assert.equal(mock.mock.callCount(), 1);
});

test('Node client bounds the response and suppresses parser and transport details',async t=>{
  const marker='private-test-marker';
  let send;
  const mock=t.mock.method(globalThis,'fetch',async()=>send());
  for (const fake of [
    ()=>new Response('{"number":1e999}'),()=>Response.json([]),()=>Response.json('string'),()=>new Response(marker),
    ()=>new Response(Uint8Array.of(0xff)),()=>new Response('x'.repeat(1024*1024+1)),
    ()=>{throw Error(marker);},
  ]) {
    send=fake;
    await assert.rejects(runCsv(sample),error=>!String(error).includes(marker));
  }
  assert.equal(mock.mock.callCount(),7);
});
