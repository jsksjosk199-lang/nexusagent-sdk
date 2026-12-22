// One-shot, first-party protocol check. No file input, account, cookies or API keys.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

const base = 'https://www.nexusagent.link';
async function post(path, data, headers={}) {
  const r=await fetch(base+path+'?ref=nx-selftest',{
    method:'POST',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(15000),
    headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream',...headers},
    body:JSON.stringify(data)
  });
  assert.ok(r.ok,'NEXUS '+path+' returned '+r.status);
  return r.status===202 ? undefined : r.json();
}
const rpc=(method,params)=>({jsonrpc:'2.0',method,params,id:randomUUID()});
const init=await post('/mcp',rpc('initialize',{
  protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'nexus-examples',version:'1.0.0'}
}));
const headers={'MCP-Protocol-Version':init.result.protocolVersion};
await post('/mcp',{jsonrpc:'2.0',method:'notifications/initialized'},headers);

async function check(name,args,label,validate) {
  const csv=name==='csv_report';
  const rest=await post(csv?'/v1/run':'/v1/clean',args);
  validate(rest);
  const tool=await post('/mcp',rpc('tools/call',{name,arguments:args}),headers);
  assert.ok(!tool.error && !tool.result.isError);
  validate(tool.result.structuredContent);
  const text=csv ? 'csv-compact:'+args.csv : 'clean:'+args.text;
  const message={kind:'message',role:'user',messageId:randomUUID(),parts:[{kind:'text',text}]};
  const a2a=await post('/a2a',rpc('message/send',{message}));
  validate(JSON.parse(a2a.result.parts[0].text));
  console.log('PASS',label,'(REST, MCP, A2A)');
}

const rows=Array.from({length:11},(_,i)=>'A'+String(i+1).padStart(2,'0')+',10,'+(i===6?'':'West'));
for (const [last,kept,total] of [['A03',11,110],['A12',12,120]]) {
  const csv=['line_id,units,region',...rows,last+',10,West'].join('\n');
  await check('csv_report',{csv,compact:true},'weekly '+last+' / '+total+' units',r=>{
    assert.equal(r.verified,true);
    assert.equal(r.input_rows,12);
    assert.equal(r.unique_rows,kept);
    assert.equal(r.duplicates_removed,12-kept);
    assert.equal(r.columns.find(c=>c.name==='units').sum,total);
    assert.equal(r.columns.find(c=>c.name==='region').missing,1);
    assert.ok(!('steps' in r));
  });
}

const text='Lunar map released\nRain sensors updated\nLunar map released\nLunar map revised';
await check('clean',{text},'briefing / 3 lines',r=>{
  assert.deepEqual(r,{text:'Lunar map released\nRain sensors updated\nLunar map revised',lines:3,removed:1,words:9});
});
