import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runA2a,runMcp,runRest,EXPECTED_RESULT} from './check.mjs';

const base='http://127.0.0.1:1/';
const secret='synthetic-sensitive-material';
const envelope=(id,result)=>({jsonrpc:'2.0',id,result});
const init=envelope('nexus-reconcile-init',{protocolVersion:'2025-11-25'});
const response=envelope('nexus-reconcile-call',{structuredContent:EXPECTED_RESULT});
const notification=()=>new Response(null,{status:202});
const sse=text=>new Response(text,{headers:{'Content-Type':'text/event-stream; charset=UTF-8'}});
const data=value=>'data: '+JSON.stringify(value)+'\n\n';
const safe=error=>!String(error).includes(secret);

test('MCP accepts multiline SSE with progress, even if a notification follows the reply',async t=>{
  const note=data({jsonrpc:'2.0',method:'notifications/progress',params:{}});
  const answer=JSON.stringify(response,null,2).split('\n').map(line=>'data: '+line).join('\r\n');
  const bodies=[Response.json(init),notification(),sse(': comment\n\n'+note+answer+'\r\n\r\n'+note)];
  const mock=t.mock.method(globalThis,'fetch',async()=>bodies.shift());
  assert.deepEqual(await runMcp(base),EXPECTED_RESULT);
  assert.equal(mock.mock.callCount(),3);
});
test('MCP rejects a missing, repeated, mismatched or failed reply',async t=>{
  let bodies;
  t.mock.method(globalThis,'fetch',async()=>bodies.shift());
  for(const last of [sse('data: [DONE]\n\n'),sse(data(response)+data(response)),
    sse(data({...response,id:'wrong'})+data(response)),Response.json({...response,error:{message:secret}}),
    Response.json({...response,id:'other'}),Response.json({...response,jsonrpc:'1.0'}),
    Response.json({...response,result:{...response.result,isError:true}}),
    Response.json({...response,result:{...response.result,content:[{type:'text',text:'{"gross":"0"}'}]}})]){
    bodies=[Response.json(init),notification(),last];
    await assert.rejects(runMcp(base),safe);
    assert.equal(bodies.length,0);
  }
});
test('bad initialization cannot start a tool or submit an acknowledgement',async t=>{
  let body;
  const mock=t.mock.method(globalThis,'fetch',async()=>Response.json(body));
  for(const item of [{...init,id:null},{...init,error:{message:secret}},{...init,result:{protocolVersion:'wrong'}}]){
    body=item;
    await assert.rejects(runMcp(base),safe);
  }
  assert.equal(mock.mock.callCount(),3);
});
test('REST status and parse failures withhold arbitrary body and key text',async t=>{
  let body;
  t.mock.method(globalThis,'fetch',async()=>body);
  for(const item of [new Response(secret,{status:503}),new Response(secret,{headers:{'content-type':'application/json'}}),
      Response.json({...EXPECTED_RESULT,[secret]:true}),new Response('x'.repeat(262145))]){
    body=item;
    await assert.rejects(runRest(base),safe);
  }
});
test('A2A refuses wrong sender, unfinished task, mixed messages and RPC errors',async t=>{
  const parts=[{kind:'text',text:JSON.stringify(EXPECTED_RESULT)}];
  const ok=envelope('nexus-reconcile-a2a',{role:'agent',kind:'message',parts});
  let body;
  t.mock.method(globalThis,'fetch',async()=>Response.json(body));
  for(const reply of [{...ok,id:'other'},{...ok,error:{message:secret}},
    {...ok,result:{...ok.result,role:'user'}},{...ok,result:{status:{state:'failed',message:ok.result}}},
    {...ok,result:{...ok.result,artifacts:[{parts}]}}]){
    body=reply;
    await assert.rejects(runA2a(base),safe);
  }
});
