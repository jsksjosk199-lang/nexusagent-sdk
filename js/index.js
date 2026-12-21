async function request(path,data) {
  const r=await fetch('https://www.nexusagent.link/v1/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw new Error('NEXUS HTTP '+r.status);
  return r.json();
}
export const plan=objective=>request('plan',{objective});
export const clean=text=>request('clean',{text});
