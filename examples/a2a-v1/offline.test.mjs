import test from 'node:test';
import assert from 'node:assert/strict';
import {replay} from './offline.mjs';
test('offline A2A replay checks both totals, movements and decisions without a fetch',async t=>{
  const blocked=t.mock.method(globalThis,'fetch',()=>{throw new Error();});
  const r=await replay();
  assert.equal(blocked.mock.callCount(),0);
  assert.deepEqual([r.mode,r.synthetic],['offline',true]);
  assert.deepEqual(r.results.map(x=>[x.before_total,x.after_total,x.gross,x.removed,x.decision]),[
    ['100','100','70',1,'review'],['100','100','0',0,'pass'],
  ]);
});
