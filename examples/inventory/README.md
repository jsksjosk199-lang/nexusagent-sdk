# Can an assistant tell zero stock from an unknown quantity?

This local MCP server exposes a single read-only tool, `lookup_sku`. A support agent can look up a variant without getting tools for editing products, changing stock or creating orders. The demo launches a real MCP client and server over stdio. Its five sample queries use invented data and require no store, credentials or language model.

## Run the sample

Use Node.js 22 or newer. From this directory, run

```sh
npm ci --ignore-scripts
npm test
npm run demo
```

| SKU | Expected response | How to handle it |
| --- | --- | --- |
| MUG-BLUE | found, 15 | Report 15 sellable units in the sample |
| MUG-RED | found, 0 | Report zero |
| PEN | ambiguous | Ask which variant the customer means |
| GIFT-CARD | untracked | Explain that the store does not track this quantity |
| UNKNOWN | not_found | Ask the customer to check the SKU |

For an MCP client, launch `node` with the absolute path to `server.mjs` as its only argument. Ask for the stock of MUG-BLUE, MUG-RED and PEN. Check that the results have `mode` set to `sample`. This example runs separately from the public NEXUS CSV endpoint.

## Optional Shopify adapter

The Shopify branch has been tested against mocked responses only. Validate it on an authorized development store before relying on live results. Use a local app with only the necessary read access. The example reads [product variants](https://shopify.dev/docs/api/admin-graphql/latest/queries/productVariants) and [inventory tracking](https://shopify.dev/docs/api/admin-graphql/latest/objects/InventoryItem) via a fixed Admin GraphQL query using API version 2026-10. Start with the `read_products` scope.

Provide `SHOPIFY_STORE` (the shop’s bare `name.myshopify.com` domain) and `SHOPIFY_ADMIN_TOKEN` to the server process through your local secret manager. Pass `--shopify` after the absolute script path. Keep credentials out of chat, client prompts, source files and issues. The server requests data directly from the configured store. The MCP client will see returned product details, so use a trusted client and treat catalog text as data.

- Confirm `mode` is `shopify` before using a result. SKUs are case-sensitive, 1–64 characters, and start with a letter or digit. The remaining characters can also include dots, underscores or hyphens.
- The query checks up to 25 candidates. If another page exists, it returns `too_many_matches` without guessing. A missing quantity returns `quantity_unknown`. On a tool error, do not infer availability.
- The signed total can be negative and covers all locations. It cannot guarantee availability for a particular warehouse or checkout.

## Compare Shopify exports without store access

If you already have two **All states** exports, [compare them locally for free](https://www.nexusagent.link/shopify-inventory?ref=inventory-example) by SKU and location using **On hand (current)**. This browser check works independently of the MCP adapter.

[Compare setup and monitoring options](../../README.md#inventory-setup-and-monitoring) for recurring reports or [request a free scope review](https://www.nexusagent.link/setup?offer=custom&ref=inventory-example) for a $199 one-time custom integration. Use invented examples and keep store details private.
