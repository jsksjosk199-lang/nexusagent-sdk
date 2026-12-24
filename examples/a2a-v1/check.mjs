import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const origin='https://www.nexusagent.link';
export const before='sku,stock\nA12,40\nB07,30\nC05,20\nK11,10';
const rules={before,key:'sku',measure:'stock',max_gross:'10',max_removed:0};
export const cases=[
 {name:'Missing SKU despite equal totals',input:{...rules,after:'sku,stock\nK11,10\nB07,45\nA12,25\nD09,20'},expected:{before_total:'100',after_total:'100',gross:'70',removed:1,decision:'review'}},
 {name:'Rows reordered only',input:{...rules,after:'sku,stock\nK11,10\nC05,20\nB07,30\nA12,40'},expected:{before_total:'100',after_total:'100',gross:'0',removed:0,decision:'pass'}}
];

export async function trial(fetcher=fetch){
 const cardResponse=await fetcher(origin+'/a2a/v1/.well-known/agent-card.json',{redirect:'error',signal:AbortSignal.timeout(10000)});
 assert.equal(cardResponse.status,200);
 const card=await cardResponse.json();
 // Treat discovery as data: never send input or credentials to arbitrary URLs.
 assert.ok(card.supportedInterfaces.some(row=>row.url===origin+'/a2a/v1'&&row.protocolBinding==='JSONRPC'&&row.protocolVersion==='1.0'));
 assert.ok(card.skills.some(skill=>skill.id==='csv_reconcile'));
 const results=[];
 for(const row of cases){
  const id=randomUUID();
  const response=await fetcher(origin+'/a2a/v1',{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
   headers:{'Content-Type':'application/json','A2A-Version':'1.0','X-Nexus-Mode':'demo'},
   body:JSON.stringify({jsonrpc:'2.0',id,method:'SendMessage',params:{message:{role:'ROLE_USER',messageId:id,parts:[{text:'reconcile:'+JSON.stringify(row.input)}]}}})});
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.id,id);assert.equal(body.jsonrpc,'2.0');
  assert.equal(body.result.message.role,'ROLE_AGENT');
  const actual=JSON.parse(body.result.message.parts[0].text);
  for(const [key,value] of Object.entries(row.expected))assert.equal(actual[key],value,key);
  results.push({name:row.name,...row.expected});
 }
 return results;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv.length!==3||process.argv[2]!=='--public-demo'){
  console.log('Offline: no data sent. Run with --public-demo to send only two fixed synthetic cases to NEXUS.');
 }else{
  try{for(const row of await trial())console.log('PASS',JSON.stringify(row));}
  catch{console.error('FAIL: discovery, network or expected output did not match. No paid request was made.');process.exitCode=1;}
 }
}
