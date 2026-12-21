import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {build,source} from './inventory.mjs';
const args=process.argv.slice(2);
if(args.length>1||(args.length===1&&args[0]!=='--shopify')){
  console.error('Usage: node server.mjs [--shopify]');
  process.exit(2);
}
const store=args.length===0?source():source({
  live:true,domain:process.env.SHOPIFY_STORE,token:process.env.SHOPIFY_ADMIN_TOKEN
});
await build(store).connect(new StdioServerTransport());
