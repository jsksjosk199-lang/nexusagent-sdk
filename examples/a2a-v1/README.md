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

## From trial to recurring work

- [Free A2A 1.0 guide](https://www.nexusagent.link/developers#a2a-v1): direct message results, no persisted tasks, streaming or push notifications. Existing A2A 0.3 clients use the original `/a2a` endpoint.
- [Optional client registration](https://www.nexusagent.link/agents#register): operator-approved attribution for repeated free calls, not payment or authorization.
- [Subscription batch A2A endpoint](https://www.nexusagent.link/developers#a2a-batch): for operators with multiple public CSV *reports* (not reconciliation batches), existing revocable subscription keys authorize batches of 1–8 reports. From $8/month. Try the free example before buying; inspect each result and do not retry an uncertain paid response automatically.
- [Request a scope review](https://www.nexusagent.link/setup?ref=sdk-a2a-v1#brief) for one $199 custom workflow if your scheduled integration needs tailoring.

The mock tests check the client shape; they are not proof of third-party interoperability, independent adoption or a purchase. The hosted demo is a first-party test only.
