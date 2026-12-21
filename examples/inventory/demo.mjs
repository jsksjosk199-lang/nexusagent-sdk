import {fileURLToPath} from 'node:url';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
const client=new Client({name:'nexus-sample',version:'1.0.0'});
const serverPath=fileURLToPath(new URL('./server.mjs',import.meta.url));
try{
  await client.connect(new StdioClientTransport({command:process.execPath,args:[serverPath]}));
  const list=await client.listTools();
  console.log('Tools:',list.tools.map(t=>t.name).join(', '));
  for(const sku of ['MUG-BLUE','MUG-RED','PEN','GIFT-CARD','UNKNOWN']){
    const result=await client.callTool({name:'lookup_sku',arguments:{sku}});
    if(result.isError)throw Error('Example lookup failed');
    console.log(result.content[0].text);
  }
}finally{await client.close()}
