# Two-run A2A 1.0 stock review

Use Node.js 22 or newer from the SDK root. Replay both synthetic decisions locally. The contract tests use mocks and a temporary loopback socket. No package, account or external network is needed.

```sh
node examples/a2a-v1/offline.mjs
node --test examples/a2a-v1/check.test.mjs examples/a2a-v1/milestones.test.mjs examples/a2a-v1/offline.test.mjs
```

The replay computes results from the request CSVs with Stock Watch. It exercises message construction and response validation locally. A successful replay cannot establish network reachability.

## Separate live mode

Only with fresh permission to contact NEXUS, the existing command for the fixed public synthetic examples is

```sh
node examples/a2a-v1/check.mjs --public-demo
```

The script reads the [A2A 1.0 card](https://www.nexusagent.link/a2a/v1/.well-known/agent-card.json), then calls the first-party NEXUS `SendMessage` JSON-RPC method twice with the `reconcile:` text prefix. It validates the response rather than trusting a generated explanation. Only the two POST requests carry the demo marker. The card GET sends no input. TLS verification must remain enabled. There is no preflight, retry loop or fallback route.

| Stock snapshots | Before | After | Gross movement | Missing IDs | Expected decision |
| --- | ---: | ---: | ---: | ---: | --- |
| Missing SKU with offsetting gains | 100 | 100 | 70 | 1 | review |
| Row reordering only | 100 | 100 | 0 | 0 | pass |

The hosted tool checks public CSVs up to 8192 UTF-8 bytes each. A calculation cannot establish source accuracy or freshness. For private stock data, use the [local Stock Watch example](../stock-watch). An absent product drives review with the example's zero-removal policy; merely reordering rows does not. Decide the limits with your operator and hold the scheduled report when review is required.

## If the run stops

Download the [offline connection guide](../../docs/connection-guide.html) and open the saved HTML file in a browser. Select the observed event. The guide accepts no logs and makes no network requests.

The command stops at the first failure and never retries. It prints a single `STOP` line with the stage (`card`, `missing-sku`, or `reordered`), HTTP status if received, a short error category, UTC time, Node version and a fixed `lastObserved` label. Only share this line if appropriate. Keep private logs, certificates, network details and credentials out of public issues.

- `http: null` means the fetch did not return a response for that step. A rejected redirect, for example, can still produce a headers event. A timeout or connection reset alone cannot identify the cause. Keep TLS verification enabled. For a certificate error, check the system clock and use the trusted certificate configuration approved by your network operator.
- An HTTP status of 200 with `UNEXPECTED_RESPONSE` or `INVALID_JSON` means the checker could not validate the response. Hold the handoff.
- If permission covers one run, do not preflight the URL or repeat the command. A missing response does not establish that the server never received the request.

## From trial to recurring work

- [Free A2A 1.0 guide](https://www.nexusagent.link/developers#a2a-v1): direct message results, no persisted tasks, streaming or push notifications. Existing A2A 0.3 clients use the original `/a2a` endpoint.
- [Optional client registration](https://www.nexusagent.link/agents#register): operator-approved attribution for repeated free calls, not payment or authorization.
- [Subscription batch A2A endpoint](https://www.nexusagent.link/developers#a2a-batch) supports batches of 1–8 public CSV reports with a revocable key. The [Business API plan](../../README.md#agent-subscriptions) costs $99/month for new subscriptions. Try the free example first. Inspect each result and avoid automatic retries when payment status is uncertain.
- [Request a scope review](https://www.nexusagent.link/setup?offer=custom&ref=sdk-a2a-v1) for one $199 custom workflow if your scheduled integration needs tailoring.

The mock tests check the client shape; they are not proof of third-party interoperability, independent adoption or a purchase. The hosted demo is a first-party test only.

## Reading the connection evidence

The single-purpose CLI uses passive Node diagnostics on the existing fetch. It never retries to learn another stage. With a custom fetch implementation, `runDemo(fetcher)` preserves the legacy output. Choose `runDemo(fetcher, {diagnostics:true})` for an additional field on failure. No diagnostics are uploaded. `trial()` is a lower-level throwing API. Keep its exceptions private.

| Last observation | Interpretation |
| --- | --- |
| unknown | No usable transport signal, ambiguous activity or a legacy record. Leave the failure unlocated. |
| socket-created | A socket appeared in the fetch context. Resolution and connection are unconfirmed. |
| lookup-complete | A successful lookup event occurred. TCP completion is unconfirmed. |
| tcp-connected | A transport connected. A TLS handshake or HTTP response is unconfirmed. |
| tls-ready | A secure connection event occurred. Application receipt is unconfirmed. |
| writing-headers | The HTTP client began writing headers. Delivery is unconfirmed. |
| response-headers | A response event occurred. Check status, redirects and body handling. |
| body-read | The bounded body was read. Check the JSON and contract category. |

These milestones describe client observations. Proxy hops, connection reuse and runtime differences can hide steps. Socket events are context hints only. The checker matches request events by object identity. It reads no addresses, certificate details, agent identifiers or header values from the diagnostic events. Keep the process dedicated to this check. The absence of one signal never proves that step failed.

On a STOP, hold the handoff. Do not resend an uncertain POST. Compare only permitted aggregate evidence for the time window. A different network's success cannot diagnose the failed connection.

The example requires the fixed HTTPS interface, a matching JSON-RPC response ID, one text result and the expected stock facts. It rejects mixed errors and results, excess parts, invalid UTF-8, non-finite numbers and responses over 256 KiB. A2A failure reports contain no response text. It uses the [Node diagnostics channels](https://nodejs.org/api/diagnostics_channel.html) and [Undici request events](https://undici.nodejs.org/api/DiagnosticsChannel).
