import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {source,build} from './inventory.mjs';
async function run(t,store){
  const [a,b]=InMemoryTransport.createLinkedPair();
  const server=build(store),client=new Client({name:'test',version:'1'});
  await server.connect(b);await client.connect(a);
  t.after(async()=>{await client.close();await server.close()});
  const {tools}=await client.listTools();
  assert.deepEqual(tools.map(t=>t.name),['lookup_sku']);
  assert.equal(tools[0].annotations.readOnlyHint,true);
  return async sku=>{
    const r=await client.callTool({name:'lookup_sku',arguments:{sku}});
    return r.isError?{failed:true}:JSON.parse(r.content[0].text);
  };
}
test('offline mode has exactly one tool and distinguishes missing, untracked, zero and duplicate',async t=>{
  const ask=await run(t,source({},()=>assert.fail('unexpected network')));
  assert.equal((await ask('MUG-BLUE')).sellable,15);
  assert.equal((await ask('MUG-RED')).sellable,0);
  assert.equal((await ask('GIFT-CARD')).status,'untracked');
  assert.equal((await ask('PEN')).status,'ambiguous');
  assert.equal((await ask('UNKNOWN')).status,'not_found');
});
const fixture={live:true,domain:'nexus-example.myshopify.com',token:'test-only'};
test('fixed read query, exact match and strict SKU input',async t=>{
  let calls=0;
  const ask=await run(t,source(fixture,async (url,opt)=>{
    calls++;
    assert.equal(url,'https://nexus-example.myshopify.com/admin/api/2026-10/graphql.json');
    assert.equal(opt.redirect,'error');
    const {query,variables}=JSON.parse(opt.body);
    assert.doesNotMatch(query,/mutation|orders|customer/i);
    assert.equal(variables.search,'sku:PEN');
    const nodes=[{sku:'PEN-2'},{sku:'PEN',product:{title:'Pen'},title:'Mini',inventoryQuantity:4,inventoryItem:{tracked:true}}];
    return Response.json({data:{productVariants:{nodes,pageInfo:{hasNextPage:false}}}});
  }));
  assert.equal((await ask('PEN')).sellable,4);
  assert.equal((await ask('PEN OR *')).failed,true);
  assert.equal(calls,1);
});
test('ambiguous pages never yield stock numbers',async t=>{
  const ask=await run(t,{mode:'sample',variants:async()=>({nodes:[],pageInfo:{hasNextPage:true}})});
  assert.equal((await ask('PEN')).status,'too_many_matches');
});
test('partial errors fail closed and invalid configuration stays offline',async t=>{
  assert.throws(()=>source({...fixture,domain:'example.com'}));
  assert.throws(()=>source({...fixture,token:''}));
  const ask=await run(t,source(fixture,async()=>Response.json({errors:[{message:'example'}],data:{productVariants:{nodes:[]}}})));
  assert.equal((await ask('PEN')).failed,true);
});
test('incomplete records cannot establish absence or a unique match',async t=>{
  const valid={sku:'PEN',product:{title:'Ink pen'},title:'Black',inventoryQuantity:4,inventoryItem:{tracked:true}};
  let nodes=[];
  const ask=await run(t,{mode:'sample',variants:async()=>({nodes,pageInfo:{hasNextPage:false}})});
  for (const mismatch of [{},null,{sku:11}]){
    nodes=[mismatch];assert.equal((await ask('PEN')).failed,true);
    nodes=[valid,mismatch];assert.equal((await ask('PEN')).failed,true);
  }
  nodes=[valid,{sku:null}];assert.equal((await ask('PEN')).sellable,4);
  nodes=[{...valid,inventoryQuantity:null}];assert.equal((await ask('PEN')).status,'quantity_unknown');
});
test('mistyped live-mode option and missing credentials cannot give synthetic stock',async()=>{
  const {spawnSync}=await import('node:child_process');
  const {fileURLToPath}=await import('node:url');
  const server=fileURLToPath(new URL('./server.mjs',import.meta.url));
  for(const args of [['--shopfiy'],['--shopify','--sample'],['--shopify']]){
    const r=spawnSync(process.execPath,[server,...args],{env:{},timeout:5000,encoding:'utf8'});
    assert.ok(r.status>0);assert.equal(r.stdout,'');
  }
});
