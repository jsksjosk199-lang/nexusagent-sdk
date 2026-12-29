import test from 'node:test';
import assert from 'node:assert/strict';
import {channel} from 'node:diagnostics_channel';
import {EventEmitter, once} from 'node:events';
import {createServer} from 'node:net';
import {setImmediate as next} from 'node:timers/promises';
import {cases,runDemo} from './check.mjs';
import {maxResponseBytes} from '../../js/response.js';

const secret='synthetic-private-value';
const reset=()=>Object.assign(Error(secret),{code:'ECONNRESET'});
const diagnose=fetcher=>runDemo(fetcher,{diagnostics:true});
const publish=(name,data)=>channel(name).publish(data);
const create=request=>publish('undici:request:create',{request});
const card=()=>Response.json({
  supportedInterfaces:[{url:'https://www.nexusagent.link/a2a/v1',protocolBinding:'JSONRPC',protocolVersion:'1.0'}],
  skills:[{id:'csv_reconcile'}]
});
function checkStop(report, label, status=null, reason='ECONNRESET', stage='card') {
  assert.deepEqual(report, {ok:false,stage,http:status,reason,lastObserved:label,
    node:process.version,utc:report.utc});
  assert.doesNotMatch(JSON.stringify(report),/synthetic-private-value/);
}
for(const [last,events] of [
  ['socket-created',[]],['lookup-complete',['lookup']],['tcp-connected',['lookup','connect']],
  ['tls-ready',['connect','secureConnect']],['writing-headers',['send']],['response-headers',['send','headers']]
]){
  test('same reset, last observed '+last+', no detail leakage or listeners left',async()=>{
    const socket=new EventEmitter();
    const request={private:secret};
    let calls=0;
    const r=await diagnose(async()=>{
      calls++;
      create(request);
      publish('net.client.socket',{socket});
      for(const step of events) {
        if(step==='send')publish('undici:client:sendHeaders',{request,headers:secret});
        else if(step==='headers')publish('undici:request:headers',{request,response:{private:secret}});
        else socket.emit(step,null,secret);
      }
      throw reset();
    });
    assert.equal(calls,1);
    checkStop(r,last);
    assert.deepEqual(socket.eventNames(),[]);
  });
}
test('unknown on absent or ambiguous signals, ignores other concurrent requests',async()=>{
  checkStop(await diagnose(async()=>{ throw reset(); }),'unknown');
  checkStop(await diagnose(async()=>{
    create({});
    for(let i=0;i<2;i++)publish('net.client.socket',{socket:new EventEmitter()});
    throw reset();
  }),'unknown');
  const a={},b={};
  const reports=await Promise.all([a,b].map(key=>diagnose(async()=>{
    create(key);
    const socket=new EventEmitter();
    publish('net.client.socket',{socket});
    socket.emit('connect');
    await next();
    if(key===a)publish('undici:client:sendHeaders',{request:key});
    await next();
    throw reset();
  })));
  checkStop(reports[0],'writing-headers');
  checkStop(reports[1],'tcp-connected');
});
test('no progress or previous HTTP status carried to a later request',async()=>{
  let calls=0;
  const r=await diagnose(async()=>{
    if(++calls===1)return card();
    throw reset();
  });
  checkStop(r,'unknown',null,'ECONNRESET','missing-sku');
  assert.equal(calls,2);
});
test('a body interruption preserves the HTTP status and stops at headers',async()=>{
  const stream=new ReadableStream({start(controller){controller.error(reset());}});
  checkStop(await diagnose(async()=>new Response(stream)),'response-headers',200);
});
test('reject oversize advertised and streamed bodies, cancel the reader',async()=>{
  for(const advertised of [false,true]){
    let cancelled=false;
    const stream=new ReadableStream({
      start(c){c.enqueue(new Uint8Array(maxResponseBytes));c.enqueue(new Uint8Array(1));},
      cancel(){cancelled=true;}
    });
    const r=await diagnose(async()=>new Response(stream,{headers:advertised?{'Content-Length':String(maxResponseBytes+1)}:{}}));
    checkStop(r,'response-headers',200,'RESPONSE_TOO_LARGE');
    assert.equal(cancelled,true);
  }
});
test('reject malformed UTF-8, even when replacement would produce valid JSON',async()=>{
  checkStop(await diagnose(async()=>new Response(Uint8Array.of(34,255,34))),'response-headers',200,'INVALID_UTF8');
});
test('fail closed on a conflicting envelope, multiple parts, wrong ID or inconsistent result',async()=>{
  for(const mutation of ['error','task','part','data','id','gross','url','method']){
    let calls=0;
    const r=await diagnose(async(_,options)=>{
      assert.equal(options.redirect,'error');
      assert.equal(options.credentials,'omit');
      assert.equal(options.cache,'no-store');
      if(++calls===1)return card();
      const {id}=JSON.parse(options.body);
      const actual={...cases[0].expected};
      if(mutation==='gross')actual.gross='0';
      const parts=[{text:JSON.stringify(actual)}];
      const reply={id,jsonrpc:'2.0',result:{message:{role:'ROLE_AGENT',parts}}};
      if(mutation==='error')reply.error={message:secret};
      if(mutation==='task')reply.result.task={};
      if(mutation==='part')parts.push({text:secret});
      if(mutation==='data')parts[0].data={};
      if(mutation==='url')parts[0].url=secret;
      if(mutation==='method')reply.method=secret;
      if(mutation==='id')reply.id=secret;
      return Response.json(reply);
    });
    checkStop(r,'body-read',200,mutation==='error'?'RPC_ERROR':'UNEXPECTED_RESPONSE','missing-sku');
    assert.equal(calls,2);
  }
});
test('fixtures cannot be changed by importers',()=>{
  assert.throws(()=>{cases[0].input.before=secret;},TypeError);
  assert.throws(()=>{cases[1].expected.gross='9';},TypeError);
  assert.throws(()=>cases.pop(),TypeError);
});
test('TLS verification disabled stops before discovery',async t=>{
  const initial=process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  t.after(()=>{
    if(initial===undefined)delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
    else process.env.NODE_TLS_REJECT_UNAUTHORIZED=initial;
  });
  process.env.NODE_TLS_REJECT_UNAUTHORIZED='0';
  let calls=0;
  checkStop(await diagnose(()=>{calls++;}),'unknown',null,'TLS_REQUIRED','setup');
  assert.equal(calls,0);
});
test('loopback only: close during TLS distinguishes TCP from HTTP', {timeout:10000}, async t=>{
  // This stub reads no HTTP. End the socket on the first TLS handshake bytes.
  const server=createServer(socket=>{socket.on('error',()=>{});socket.once('data',()=>socket.destroy());});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  let calls=0;
  const r=await diagnose(async()=>{
    calls++;
    return fetch('https://127.0.0.1:'+server.address().port,{redirect:'error',signal:AbortSignal.timeout(4000)});
  });
  assert.equal(calls,1);
  assert.equal(r.stage,'card');
  assert.equal(r.http,null);
  assert.equal(r.lastObserved,'tcp-connected');
  assert.doesNotMatch(JSON.stringify(r),/127\.0\.0\.1/);
});
