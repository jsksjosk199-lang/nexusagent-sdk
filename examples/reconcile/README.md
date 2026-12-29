# Reconcile inventory changes through three agent interfaces

This dependency-free example compares two invented stock snapshots. Row and column order change, total stock remains 100, and the result still detects 70 units of gross movement: 35 gained and 35 lost. One SKU was added, one was removed, and the supplied rules require review.

Run the fixed public demo with no login or API key:

```sh
node examples/reconcile/check.mjs --public-demo
```

This explicit mode contacts only `https://www.nexusagent.link` and sends the immutable synthetic CSV strings embedded in the script. It does not read user files. Redirects are rejected. Passing a public URL directly is not allowed; ordinary URL arguments are restricted to loopback HTTP.

## What the example checks

The request uses `sku` as the unique key, `stock` as the numeric measure, a maximum gross movement of 10, and no removed rows:

```json
{"before":"sku,stock\nA12,40\nB07,30\nC05,20\nK11,10","after":"stock,sku\n10,K11\n45,B07\n25,A12\n20,D09","key":"sku","measure":"stock","max_gross":"10","max_removed":0}
```

The before and after totals are both 100, so `net` is 0 and `balanced` is true. That does not mean nothing changed. Gross movement is 70: gains and losses are 35 each. The added row contributes 20, the removed row contributes -20, and changes to matched rows offset to 0. Because gross movement exceeds 10 and one row was removed, `decision` is `review` with reasons `gross_limit` and `removed_limit`.

The script checks the same result through:

- `POST /v1/reconcile` with the request object.
- Streamable HTTP MCP using the `csv_reconcile` tool.
- A2A `message/send` with one text part containing `reconcile:` followed by the compact JSON request.

It prints one PASS line for each interface.

## Run against a local service

Use Node.js 22 or newer. Start the NEXUS web service locally, then pass its loopback origin:

```sh
node examples/reconcile/check.mjs http://127.0.0.1:8787
```

The local check uses the same built-in synthetic data. It does not read files from disk.

## Run the offline tests

```sh
node --test examples/reconcile/check.test.mjs
```

The tests start an ephemeral loopback server and mock the fixed public origin. They verify the REST, MCP, and A2A request shapes, the exact aggregate result and review reasons, redirect rejection, and the loopback-only guard. They make no external request.

## Response checks

This fixture supports the 2025-11-25 MCP version, an empty 202 acknowledgement and one matching JSON-RPC reply per request. A bounded event stream may include progress and multiline data. Each response must finish within the request timeout. The fixture holds ambiguous streams, incomplete A2A tasks and contradictory reports. It limits each response to 256 KiB and does not reconnect. This is a narrow example for the fixed report, with no general streaming or other protocol version negotiation.
