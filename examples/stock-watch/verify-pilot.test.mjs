import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {required,verify} from './verify-pilot.mjs';

const pass = (name,extra={}) => ({type:'test:pass',data:{
  name, file:fileURLToPath(new URL('./pilot.test.mjs', import.meta.url)),
  nesting:0,details:{type:'test'}, ...extra,
}});
const results=required.map(n=>pass(n));
const end={type:'test:summary', data:{success:true,counts:{failed:0,cancelled:0,skipped:0,todo:0}}};
const other=pass('extra');
test('expected named tests allow unrelated extra passes',async()=>{
  for(const additional of [[],[other]]){
    assert.deepEqual(await verify([...results,...additional,end]),
      {schema:'nexus.pilot/v1',decision:'pass',required:3,passed:3});
  }
});
for(const [label,replacement] of Object.entries({
  duplicate:[results[1]], missing:[other], nested:[pass(required[0],{nesting:1})],
  suite:[pass(required[0],{details:{type:'suite'}}),other],
  skip:[pass(required[0],{skip:true}),other],
  todo:[pass(required[0],{todo:'later'}),other],
  'wrong file':[pass(required[0],{file:'unrelated.test.mjs'})],
})){
  test('count alone would miss '+label,async()=>{
    const events=[...replacement,...results.slice(1)];
    assert.ok(events.length>=3);
    assert.equal((await verify([...events,end])).decision,'hold');
  });
}
test('rejects failures, repeated cases and incomplete event feeds',async()=>{
  for(const extra of [[],[end,end],[{type:'test:fail'},end],[results[1],end],[end,other]]){
    assert.equal((await verify([...results,...extra])).decision,'hold');
  }
});
