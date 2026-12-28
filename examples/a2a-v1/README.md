# Two-run A2A 1.0 stock review

Use Node.js 22 or newer; no dependencies or credentials. First inspect and run the offline tests:

```sh
node --test examples/a2a-v1/check.test.mjs
```

With permission to contact NEXUS, run the fixed public synthetic examples:

```sh
node examples/a2a-v1/check.mjs --public-demo
```

The script reads the [A2A 1.0 card](https://www.nexusagent.link/a2a/v1/.well-known/agent-card.json), then calls the first-party NEXUS `SendMessage` JSON-RPC method twice with the `reconcile:` text prefix. It validates the response rather than trusting a generated explanation. No files, credentials, purchases or third-party agent calls; all requests are marked as demo traffic.

| Stock snapshots | Before | After | Gross movement | Missing IDs | Expected decision |
| --- | ---: | ---: | ---: | ---: | --- |
| Missing SKU with offsetting gains | 100 | 100 | 70 | 1 | review |
| Row reordering only | 100 | 100 | 0 | 0 | pass |

The hosted tool checks public CSVs up to 8192 UTF-8 bytes each. A calculation cannot establish source accuracy or freshness. For private stock data, use the [local Stock Watch example](../stock-watch). An absent product drives review with the example's zero-removal policy; merely reordering rows does not. Decide the limits with your operator and hold the scheduled report when review is required.

## If the run stops

The command stops at the first failure and never retries. It prints a single `STOP` line with the stage (`card`, `missing-sku`, or `reordered`), HTTP status if received, a short error category, UTC time and Node version. Only share this line if appropriate. Keep private logs, certificates, network details and credentials out of public issues.

- `http: null` means the checker received no HTTP response for that step. A timeout or connection reset alone cannot identify the cause. Keep TLS verification enabled. For a certificate error, check the system clock and use the trusted certificate configuration approved by your network operator.
- An HTTP status of 200 with `UNEXPECTED_RESPONSE` or `INVALID_JSON` means the checker could not validate the response. Hold the handoff.
- If permission covers one run, do not preflight the URL or repeat the command. A missing response does not establish that the server never received the request.

## From trial to recurring work

- [Free A2A 1.0 guide](https://www.nexusagent.link/developers#a2a-v1): direct message results, no persisted tasks, streaming or push notifications. Existing A2A 0.3 clients use the original `/a2a` endpoint.
- [Optional client registration](https://www.nexusagent.link/agents#register): operator-approved attribution for repeated free calls, not payment or authorization.
- [Subscription batch A2A endpoint](https://www.nexusagent.link/developers#a2a-batch) supports batches of 1–8 public CSV reports with a revocable key. The [Business API plan](../../README.md#agent-subscriptions) costs $99/month for new subscriptions. Try the free example first. Inspect each result and avoid automatic retries when payment status is uncertain.
- [Request a scope review](https://www.nexusagent.link/setup?offer=custom&ref=sdk-a2a-v1) for one $199 custom workflow if your scheduled integration needs tailoring.

The mock tests check the client shape; they are not proof of third-party interoperability, independent adoption or a purchase. The hosted demo is a first-party test only.
