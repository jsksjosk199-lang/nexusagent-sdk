import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {run} from './check.mjs';

const fixture = name => fileURLToPath(new URL(name+'.csv',import.meta.url));
async function check(after, maxGross, maxRemoved) {
  let contacted = false;
  const result = await run([fixture('before'), after, '--local', '--max-gross', maxGross,
    '--max-removed', maxRemoved],{request:async()=>{contacted=true;throw Error('Unexpected network request')}});
  assert.equal(contacted,false);
  assert.equal(result.output.before_total,'100');
  assert.equal(result.output.after_total,'100');
  return result;
}

test('ignore harmless row and column reordering',async t=>{
  const dir = await mkdtemp(join(tmpdir(),'nexus-pilot-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'reordered.csv');
  await writeFile(file,'stock,sku\n10,K11\n20,C05\n40,A12\n30,B07\n');
  const r=await check(file,'10','0');
  assert.equal(r.code,0);
  assert.equal(r.output.decision,'pass');
  assert.equal(r.output.gross,'0');
  assert.equal(r.output.unchanged,4);
});

for (const [gross,removed,decision,code] of [['10','0','review',2],['70','1','pass',0]]) {
  test('one missing SKU at limits '+gross+' and '+removed+' returns '+decision,async()=>{
    const r=await check(fixture('after'),gross,removed);
    assert.equal(r.code,code);
    assert.equal(r.output.decision,decision);
    assert.equal(r.output.gross,'70');
    assert.equal(r.output.removed,1);
    assert.deepEqual(r.output.reasons,code===2?['gross_limit','removed_limit']:[]);
  });
}
