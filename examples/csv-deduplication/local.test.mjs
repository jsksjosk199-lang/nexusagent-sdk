import assert from 'node:assert/strict';
import test from 'node:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const cli=fileURLToPath(new URL('../../skills/nexus-agent-tools/scripts/csv.mjs',import.meta.url));
const orders=readFileSync(new URL('./orders.csv',import.meta.url));
const run=(input,args=[])=>spawnSync(process.execPath,[cli,...args],{input,encoding:'utf8',env:{}});
test('show the effect of row identity without printing labels or cells',()=>{
  const a=run(orders);
  assert.equal(a.status,0);
  assert.deepEqual(JSON.parse(a.stdout),{inputRows:4,uniqueRows:3,removed:1,examples:[{first:1,repeat:2}],risky:false,saved:false});
  const b=run(readFileSync(new URL('./without-ids.csv',import.meta.url)));
  assert.equal(JSON.parse(b.stdout).uniqueRows,2);
  assert.doesNotMatch(a.stdout+a.stderr+b.stdout+b.stderr,/Lamp|order_id/);
});
test('preserve quoted fields and never replace existing files',t=>{
  const dir=mkdtempSync(join(tmpdir(),'nexus-csv-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'unique.csv');
  const input='\uFEFFsku,units\r\n"Desk, red",2\r\n"Desk, red",2\r\n';
  const args=['--save',file];
  assert.equal(run(input,args).status,0);
  assert.equal(run(orders,args).status,1);
  assert.equal(readFileSync(file,'utf8'),'\uFEFFsku,units\r\n"Desk, red",2\r\n');
});
test('reject malformed or oversized data and block export of flagged cells',t=>{
  const dir=mkdtempSync(join(tmpdir(),'nexus-csv-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'output.csv');
  for(const input of ['label\n=1+1','a,b\nonly-one-field','n\n'+'0'.repeat(2097152),Buffer.from([255])]){
    const r=run(input,['--save',file]);
    assert.equal(r.status,1);
    assert.equal(r.stdout,'');
    assert.equal(existsSync(file),false);
  }
  assert.equal(JSON.parse(run('label\n=1+1').stdout).risky,true);
});
