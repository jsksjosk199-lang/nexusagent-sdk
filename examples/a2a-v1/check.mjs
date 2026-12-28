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

// Only emit fixed labels, numeric HTTP statuses and known runtime error codes.
// Never copy a server message, response body, certificate or proxy URL into a public issue.
const safeCodes=new Set([
 'CERT_HAS_EXPIRED','CERT_NOT_YET_VALID','CERT_UNTRUSTED','CERT_REVOKED',
 'UNABLE_TO_VERIFY_LEAF_SIGNATURE','UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
 'DEPTH_ZERO_SELF_SIGNED_CERT','SELF_SIGNED_CERT_IN_CHAIN','ERR_TLS_CERT_ALTNAME_INVALID',
 'ERR_SSL_WRONG_VERSION_NUMBER','ERR_TLS_HANDSHAKE_TIMEOUT','ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION',
 'ENOTFOUND','EAI_AGAIN','ECONNRESET','ECONNREFUSED','ETIMEDOUT','ENETUNREACH',
 'EHOSTUNREACH','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_SOCKET'
]);

function category(error,status){
 if(status!==null&&status!==200)return 'HTTP_STATUS';
 if(error?.name==='TimeoutError')return 'TIMEOUT';
 for(const code of [error?.cause?.code,error?.code]){
  if(safeCodes.has(code))return code;
  if(typeof code==='string'&&/^ERR_(SSL|TLS)_/.test(code))return 'TLS_ERROR';
 }
 if(status===null)return 'REQUEST_FAILED';
 return error instanceof SyntaxError?'INVALID_JSON':'UNEXPECTED_RESPONSE';
}

// Keep trial()'s original throwing API. This reporting wrapper adds no requests or retries.
export async function runDemo(fetcher=fetch){
 const stages=['card','missing-sku','reordered'];
 let step=-1,status=null;
 try{
  const results=await trial(async(url,options)=>{
   step++;
   status=null;
   const response=await fetcher(url,options);
   if(Number.isInteger(response.status)&&response.status>=100&&response.status<=599)status=response.status;
   return response;
  });
  return {ok:true,results};
 }catch(error){
  return {ok:false,stage:stages[step]??'setup',http:status,reason:category(error,status),
   utc:new Date().toISOString(),node:process.version};
 }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv.length!==3||process.argv[2]!=='--public-demo'){
  console.log('Offline: no data sent. Run with --public-demo to send only two fixed synthetic cases to NEXUS.');
 }else{
  const outcome=await runDemo();
  if(outcome.ok){
   for(const row of outcome.results)console.log('PASS',JSON.stringify(row));
  }else{
   console.error('STOP',JSON.stringify(outcome));
   process.exitCode=1;
  }
 }
}
