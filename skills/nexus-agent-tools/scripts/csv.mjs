// CLI for local CSV cleanup. No network, package installation or shell calls.
import {open} from 'node:fs/promises';
import {dedupe} from './dedupe.mjs';

const usage='node csv.mjs [--save new.csv] < input.csv';
async function main(){
  const args=process.argv.slice(2);
  if(args.length!==0 && (args.length!==2||args[0]!=='--save'||!/\.csv$/i.test(args[1]))){
    throw Error(usage);
  }
  if(process.stdin.isTTY)throw Error(usage);
  const chunks=[];
  let size=0;
  for await(const data of process.stdin){
    size+=data.length;
    if(size>2097152)throw Error('Use a CSV of at most 2 MiB.');
    chunks.push(data);
  }
  let csv;
  try{csv=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.concat(chunks))}
  catch{throw Error('Use a UTF-8 CSV file.')}
  const {inputRows,uniqueRows,removed,examples,risky,output}=dedupe(csv);
  if(args.length){
    if(risky)throw Error('Review formula-like cells in a text editor before exporting. No file was created.');
    let dest;
    try{dest=await open(args[1],'wx',0o600)}
    catch{throw Error('Choose a new, writable CSV path. Existing files are never overwritten.')}
    try{await dest.writeFile(output,'utf8')}
    catch{throw Error('Incomplete file. Check local storage and remove the partial output.')}
    finally{await dest.close()}
  }
  console.log(JSON.stringify({inputRows,uniqueRows,removed,examples,risky,saved:args.length>0}));
}
main().catch(err=>{console.error(err.code?'Local I/O failed. Check permissions and available space.':err.message);process.exitCode=1});
