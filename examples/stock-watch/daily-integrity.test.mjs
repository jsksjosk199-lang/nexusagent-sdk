import test from 'node:test';
import assert from 'node:assert/strict';
import {copyFile,link,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {daily} from './daily.mjs';
import {run} from './check.mjs';
const now = new Date('2026-12-29T00:05:00Z');
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(),'daily-check-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const paths = ['27','28'].map(d=>join(dir,'2026-12-'+d+'.csv'));
  await writeFile(paths[0],'sku,stock\nprivate,3');
  return {dir,paths};
}
test('ordinary scheduled checks hold a reused file even under two different date names',async t=>{
  const {dir,paths}=await fixture(t);
  await link(...paths);
  const r=await daily([dir],now);
  assert.equal(r.code,1);
  assert.equal(r.output.decision,'error');
  assert.doesNotMatch(JSON.stringify(r),/private|daily-check-/);
});
test('independently saved identical snapshots can pass',async t=>{
  const {dir,paths}=await fixture(t);
  await copyFile(...paths);
  assert.equal((await daily([dir],now)).code,0);
});
test('duplicate flags never relax a hold or cause an upload',async t=>{
  const {dir,paths}=await fixture(t);
  await writeFile(paths[1],'sku,stock\nprivate,33');
  const flags=['--max-gross','0','--max-gross=50'];
  assert.equal((await daily([dir,...flags],now)).code,1);
  let calls=0;
  for(const mode of ['--local','--send-public']) {
    assert.equal((await run([...paths,mode,...flags],{request:()=>{calls++;}})).code,1);
  }
  assert.equal(calls,0);
});
