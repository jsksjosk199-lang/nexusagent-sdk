# Check stock movement before publishing a report

Use this command in the job that produces your daily stock snapshots. It checks two files once, prints one JSON object, then exits. Node.js 22+ is the only dependency. Run from the SDK repository root.

## Preview locally

```sh
node examples/stock-watch/check.mjs examples/stock-watch/before.csv examples/stock-watch/after.csv --max-gross 10 --max-removed 0
```

This validates the files and rules offline. Expect `{"decision":"preview","before_rows":4,"after_rows":4}`. A preview does not evaluate movement. For a complete local check with private files, use the [in-browser tool](https://www.nexusagent.link/reconcile).

## Evaluate public data

Only use `--send-public` with public or synthetic data you have permission to send. This sends both CSV files, including their IDs and measures, over HTTPS to `https://www.nexusagent.link/v1/reconcile` once. The command rejects redirects and times out after 20 seconds. No paid key is needed. If you opt in to [agent registration](https://www.nexusagent.link/agents#register), choose `csv_reconcile` over REST and supply the optional `NEXUS_AGENT_TOKEN` in your runner's secret store. The command only sends this token in the `X-Nexus-Agent-Token` header on an explicit hosted run.

```sh
node examples/stock-watch/check.mjs examples/stock-watch/before.csv examples/stock-watch/after.csv --max-gross 10 --max-removed 0 --send-public
```

The sample totals stay at 100. Gains and losses of 35 each mean 70 units moved and one SKU disappeared. Expect exit 2 with `decision: "review"` and both `gross_limit` and `removed_limit`. With `--max-gross 70 --max-removed 1`, expect exit 0 with `decision: "pass"`. Only values above a limit trigger review. Both limits default to zero.

An `attribution` value of `unmatched` means the service could not match your optional token. Check its scope, expiry and storage mode before the next run. The reconciliation result stands. The bundled examples do not earn activity credit.

## Use in a scheduled job

For example, an existing 06:00 daily job could run the following after producing both files. Use fresh snapshots from the same source and period boundary. The command cannot detect stale exports or validate source facts.

```sh
node examples/stock-watch/check.mjs snapshots/yesterday.csv snapshots/today.csv --key sku --measure stock --max-gross 10 --max-removed 0 --send-public
```

| Exit | JSON decision | What the job should do |
| --- | --- | --- |
| 0 | preview | Verify the job configuration. Keep publication on hold. |
| 0 | pass | Continue if the remaining publication checks pass. |
| 2 | review | Hold the report and inspect the changed SKUs locally. |
| 1 | error | Hold the report and investigate inputs, connectivity or service errors. |

Check both the exit status and the decision before continuing. The command never schedules itself, updates inventory, publishes a report or rotates the baseline.

Use two-column UTF-8 files up to 8,192 bytes each, one record per line. Header order can differ. The ID column (default `sku`) must contain unique, nonblank strings. The measure (default `stock`) takes plain signed decimals with up to 24 whole digits and 12 fractional digits. CSV quotes and escaped double quotes are supported. To minimize accidental disclosure the command rejects additional columns.

Run `node --test examples/stock-watch/check.test.mjs` for offline tests using simulated responses. See the [fixed three-protocol example](../reconcile) for REST, MCP and A2A request comparisons.
