# Choose and verify a stock-check provider

This local simulation uses the [Stock Watch](../stock-watch) checker and two synthetic CSVs. Run it from the SDK root on Node.js 22+. No account, key, network request or wallet is involved.

```sh
node examples/agent-market/simulate.mjs
node --test examples/agent-market/simulate.test.mjs
```

## Follow one request

1. The buyer scans the [fixture directory](providers.json) for `csv_reconcile` with at least 95% reliability. All reliability values are invented for the example.
2. Its target is 10,000 micro-USDC and its hard budget is 12,000. Each simulated provider can accept the target, keep a cheaper ask or counter at its minimum. The buyer rejects over-budget quotes, ranks the rest by lowest price and breaks ties by higher reliability, then ID.
3. The cheapest candidate, `stale`, returns a deliberately corrupted total. The buyer rejects that result and tries `steady`. Both run the actual checker in local mode.
4. Verification compares both input snapshots, the expected exit code and every summary field to the [independent acceptance example](../reconcile/check.mjs). The correct outcome is **review**. Both totals equal 100 but one SKU disappears and movement totals 70. A valid review holds the stock report while satisfying the buyer's test.
5. The printed receipt allocates 10,019 simulated micro-USDC. At 500 basis points the platform share rounds down to 500 and the provider gets 9,519. Failed attempts receive no allocation.

The command exits 0 for a verified delivery and 1 if no provider qualifies or verification fails for every candidate. This exit status describes the simulation. Read `stock_decision` separately before interpreting the stock report.

## Change the budget

```sh
node --input-type=module -e "import { simulate } from './examples/agent-market/simulate.mjs'; console.log(await simulate({ budget_micro: '10000' }))"
```

Only the faulty provider fits that budget, so `selected` and `allocation` stay null. All amounts use integer strings in millionths of one USDC. The fee calculation follows the [NEXUS preview rules](https://www.nexusagent.link/v1/fees).

The fixture tests one known answer. It cannot establish correctness on new business data or measure real provider reliability. Providers are simulated locally. The receipt records no purchase, settlement, platform revenue or payout.
