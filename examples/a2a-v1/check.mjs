import {observeFetch} from './milestones.mjs';
import {ResponseError, parseJson, requireShape, responseJson} from '../../js/response.js';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const origin='https://www.nexusagent.link';
export const before='sku,stock\nA12,40\nB07,30\nC05,20\nK11,10';
const rules={before,key:'sku',measure:'stock',max_gross:'10',max_removed:0};
export const cases=[
 {name:'Missing SKU despite equal totals',input:{...rules,after:'sku,stock\nK11,10\nB07,45\nA12,25\nD09,20'},expected:{before_total:'100',after_total:'100',gross:'70',removed:1,decision:'review'}},
 {name:'Rows reordered only',input:{...rules,after:'sku,stock\nK11,10\nC05,20\nB07,30\nA12,40'},expected:{before_total:'100',after_total:'100',gross:'0',removed:0,decision:'pass'}}
];

// Lock both what the demo can send and what it will accept.
for (const row of cases) {
 Object.freeze(row.input);
 Object.freeze(row.expected);
 Object.freeze(row);
}
Object.freeze(cases);

export async function trial(fetcher=fetch){
 return execute(fetcher);
}

async function execute(fetcher,progress){
 if(process.env.NODE_TLS_REJECT_UNAUTHORIZED==='0')throw new ResponseError('TLS_REQUIRED');
 const cardResponse=await fetcher(origin+'/a2a/v1/.well-known/agent-card.json',{redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(10000)});
 const card=await responseJson(cardResponse,progress);
 // Treat discovery as data: never send input or credentials to arbitrary URLs.
 requireShape(Array.isArray(card?.supportedInterfaces)&&card.supportedInterfaces.some(row=>row?.url===origin+'/a2a/v1'&&row.protocolBinding==='JSONRPC'&&row.protocolVersion==='1.0'));
 requireShape(Array.isArray(card.skills)&&card.skills.some(skill=>skill?.id==='csv_reconcile'));
 const results=[];
 for(const row of cases){
  const id=randomUUID();
  const response=await fetcher(origin+'/a2a/v1',{method:'POST',redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000),
   headers:{'Content-Type':'application/json','A2A-Version':'1.0','X-Nexus-Mode':'demo'},
   body:JSON.stringify({jsonrpc:'2.0',id,method:'SendMessage',params:{message:{role:'ROLE_USER',messageId:id,parts:[{text:'reconcile:'+JSON.stringify(row.input)}]}}})});
  const body=await responseJson(response,progress);
  requireShape(body?.id===id&&body.jsonrpc==='2.0'&&!Object.hasOwn(body,'method'));
  if(Object.hasOwn(body,'error'))throw new ResponseError('RPC_ERROR');
  const message=body.result?.message;
  requireShape(message?.role==='ROLE_AGENT'&&!Object.hasOwn(body.result,'task'));
  const parts=message.parts;
  requireShape(Array.isArray(parts)&&parts.length===1&&typeof parts[0]?.text==='string');
  requireShape(!['data','file','raw','url'].some(key=>Object.hasOwn(parts[0],key)));
  const actual=parseJson(parts[0].text);
  for(const [key,value] of Object.entries(row.expected))requireShape(actual?.[key]===value);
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

const knownFailures=new Set(['INVALID_JSON','UNEXPECTED_RESPONSE','RPC_ERROR',
 'RESPONSE_TOO_LARGE','INVALID_UTF8','TLS_REQUIRED','HTTP_STATUS']);

function category(error,status){
 if(error instanceof ResponseError&&knownFailures.has(error.message))return error.message;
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
export async function runDemo(fetcher=fetch,{diagnostics=false}={}){
 const progress=diagnostics?{lastObserved:'unknown'}:undefined;
 const stages=['card','missing-sku','reordered'];
 let step=-1,status=null;
 try{
  const results=await execute(async(url,options)=>{
   step++;
   status=null;
   if(progress)progress.lastObserved='unknown';
   const send=()=>fetcher(url,options);
   const response=progress?await observeFetch(send,progress):await send();
   if(Number.isInteger(response.status)&&response.status>=100&&response.status<=599)status=response.status;
   return response;
  },progress);
  return {ok:true,results};
 }catch(error){
  return {ok:false,stage:stages[step]??'setup',http:status,reason:category(error,status),...progress,
   utc:new Date().toISOString(),node:process.version};
 }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv.length!==3||process.argv[2]!=='--public-demo'){
  console.log('Offline. Run node examples/a2a-v1/offline.mjs for a local replay. No requests sent.');
  if(process.argv.length>2)process.exitCode=2;
 }else{
  const outcome=await runDemo(fetch,{diagnostics:true});
  if(outcome.ok){
   for(const row of outcome.results)console.log('PASS',JSON.stringify(row));
  }else{
   console.error('STOP',JSON.stringify(outcome));
   process.exitCode=1;
  }
 }
}
