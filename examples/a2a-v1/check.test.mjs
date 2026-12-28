import {test} from 'node:test';
import assert from 'node:assert/strict';
import {trial,cases,runDemo} from './check.mjs';

test('mock discovery and both synthetic requests; no paid call or credential',async()=>{
 let count=0;
 const mock=async(url,options)=>{
  if(count++===0)return Response.json({supportedInterfaces:[{url:'https://www.nexusagent.link/a2a/v1',protocolVersion:'1.0',protocolBinding:'JSONRPC'}],skills:[{id:'csv_reconcile'}]});
  assert.equal(url,'https://www.nexusagent.link/a2a/v1');
  assert.equal(options.headers['X-Nexus-Mode'],'demo');assert.equal(options.headers.Authorization,undefined);
  const data=JSON.parse(options.body);
  assert.equal(data.method,'SendMessage');assert.equal(data.params.message.role,'ROLE_USER');
  const row=cases[count-2];assert.deepEqual(JSON.parse(data.params.message.parts[0].text.slice('reconcile:'.length)),row.input);
  return Response.json({jsonrpc:'2.0',id:data.id,result:{message:{role:'ROLE_AGENT',parts:[{text:JSON.stringify(row.expected)}]}}});
 };
 assert.equal((await trial(mock)).length,2);assert.equal(count,3);
});
test('unexpected discovery rejects before POST',async()=>{
 let count=0;
 await assert.rejects(trial(async()=>{count++;return Response.json({supportedInterfaces:[{url:'https://example.org/a2a',protocolVersion:'1.0',protocolBinding:'JSONRPC'}]});}));
 assert.equal(count,1);
});

const card=()=>Response.json({supportedInterfaces:[{url:'https://www.nexusagent.link/a2a/v1',
 protocolVersion:'1.0',protocolBinding:'JSONRPC'}],skills:[{id:'csv_reconcile'}]});
const agent=(body,actual)=>Response.json({jsonrpc:'2.0',id:JSON.parse(body).id,
 result:{message:{role:'ROLE_AGENT',parts:[{text:JSON.stringify(actual)}]}}});

for(const [code,reason] of [
 ['UNABLE_TO_VERIFY_LEAF_SIGNATURE','UNABLE_TO_VERIFY_LEAF_SIGNATURE'],
 ['ERR_TLS_CERT_ALTNAME_INVALID','ERR_TLS_CERT_ALTNAME_INVALID'],
 ['ERR_SSL_private-material','TLS_ERROR'],['ECONNRESET','ECONNRESET'],
 ['ENOTFOUND','ENOTFOUND'],['private-material','REQUEST_FAILED']
]){
 test('safe failure at discovery: '+reason,async()=>{
  let calls=0;
  const result=await runDemo(async(url,options)=>{
   calls++;
   assert.equal(url,'https://www.nexusagent.link/a2a/v1/.well-known/agent-card.json');
   assert.equal(options.redirect,'error');
   throw new TypeError('private-material',{cause:Object.assign(Error('private-material'),{code})});
  });
  assert.equal(calls,1);
  assert.deepEqual(result,{ok:false,stage:'card',http:null,reason,utc:result.utc,node:process.version});
  assert.equal(new Date(result.utc).toISOString(),result.utc);
  assert.doesNotMatch(JSON.stringify(result),/private-material/);
 });
}
test('card timeout stops after one attempt',async()=>{
 let calls=0;
 const result=await runDemo(async()=>{calls++;throw new DOMException('private-material','TimeoutError')});
 assert.equal(result.reason,'TIMEOUT');assert.equal(calls,1);
});
test('card with wrong interface is rejected before attempting either message',async()=>{
 let calls=0;
 const result=await runDemo(async()=>{calls++;return Response.json({supportedInterfaces:[]})});
 assert.deepEqual([result.stage,result.http,result.reason,calls],['card',200,'UNEXPECTED_RESPONSE',1]);
});
test('HTTP error on first message stops without exposing response or sending again',async()=>{
 let calls=0;
 const result=await runDemo(async()=>++calls===1?card():new Response('private-material',{status:503}));
 assert.deepEqual([result.stage,result.http,result.reason,calls],['missing-sku',503,'HTTP_STATUS',2]);
 assert.doesNotMatch(JSON.stringify(result),/private-material/);
});
test('second network failure clears prior status, withholds partial success and never retries',async()=>{
 let calls=0;
 const result=await runDemo(async(url,options)=>{
  calls++;
  if(calls===1)return card();
  if(calls===2)return agent(options.body,cases[0].expected);
  throw new TypeError('private-material',{cause:{code:'ECONNRESET'}});
 });
 assert.deepEqual([result.stage,result.http,result.reason,calls],['reordered',null,'ECONNRESET',3]);
 assert.equal('results' in result,false);assert.doesNotMatch(JSON.stringify(result),/private-material/);
});
test('malformed and mismatched data are never echoed in diagnostics',async()=>{
 for(const reason of ['INVALID_JSON','UNEXPECTED_RESPONSE']){
  let calls=0;
  const result=await runDemo(async(url,options)=>{
   if(++calls===1)return card();
   return reason==='INVALID_JSON'?new Response('private-material'):agent(options.body,{gross:'private-material'});
  });
  assert.deepEqual([result.stage,result.http,result.reason,calls],['missing-sku',200,reason,2]);
  assert.doesNotMatch(JSON.stringify(result),/private-material/);
 }
});
test('successful report retains both decisions with one card and two demo calls',async()=>{
 const requests=[];
 const result=await runDemo(async(url,options)=>{
  requests.push([options.method??'GET',options.redirect,options.headers?.['X-Nexus-Mode']]);
  return requests.length===1?card():agent(options.body,{...cases[requests.length-2].expected,extra:'ignored'});
 });
 assert.deepEqual(requests,[['GET','error',undefined],['POST','error','demo'],['POST','error','demo']]);
 assert.deepEqual(result,{ok:true,results:cases.map(row=>({name:row.name,...row.expected}))});
});
