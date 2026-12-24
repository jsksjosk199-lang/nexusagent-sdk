import {test} from 'node:test';
import assert from 'node:assert/strict';
import {trial,cases} from './check.mjs';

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
