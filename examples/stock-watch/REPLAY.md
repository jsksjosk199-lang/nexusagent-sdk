# Would a different limit hide a stock problem?

Both snapshots total 100. One product disappears. Increases of 35 and decreases of 35 produce 70 units of gross change. Current limits allow 10 units of movement and no missing products. The proposal allows 70 units and one missing product.

| Comparison | Current | Proposed | What changes |
| --- | --- | --- | --- |
| Missing product, totals unchanged | Hold | Pass | One hold would clear |
| Same products, reordered | Pass | Pass | No change |
| Zero-stock product removed | Hold | Pass | One hold would clear |

A cleared hold says the rule changed. It provides no evidence that the source data was corrected. Keep the current limits under operator control. This tool takes the current settings as inputs and cannot authenticate who approved them.

## Try the sample

Use Node.js 22 or later from the SDK root. No account, dependencies, hosted calls or credentials are needed. Keep the Stock Watch folder together when copying the example.

```sh
node examples/stock-watch/guard.mjs examples/stock-watch/before.csv examples/stock-watch/after.csv --max-gross 10 --max-removed 0 --try-gross 70 --try-removed 1
```

Expect exit **2**. The JSON contains `decision: "review"`, `policy_changed: true` and one `would_clear`. The proposed pass is informational. All four limits are required exactly once. A value equal to the limit passes. Decimal formatting such as 10 and 10.0 counts as the same rule.

## Open the offline viewer

[Open Stock Watch Replay](https://www.nexusagent.link/stock-watch) to try the example or download the offline HTML file. Calculations run on your device.

Build a standalone browser document from this example.

```sh
node examples/stock-watch/build-viewer.mjs > NEXUS-Stock-Watch.html
```

Open the generated HTML locally in a browser with JavaScript enabled. Try **Same alert count, different days**. The current and proposed rules each flag one report, but each flags a different day. Inspect both comparisons in the selector. The example limits adjust when you change scenarios.

To use your own files, select **Your CSV files**, enter both sets of limits and pick two snapshots or a daily series. For an undated pair confirm the older export is first. Dated files sort by date. With three or more snapshots use consecutive completed UTC dates. The browser keeps the measurements in memory. Reset to clear the selection. Save summary JSON downloads the limited result only. The builder embeds fixed synthetic data and never reads local CSV exports.

## Compare a reporting window

```sh
node examples/stock-watch/guard.mjs --history /srv/nexus-stock --days 7 --through 2026-12-26 --max-gross 10 --max-removed 0 --try-gross 70 --try-removed 1
```

Seven comparisons require eight distinct files from 2026-12-19.csv through 2026-12-26.csv. Choose 1 to 31 comparisons. Omit `--through` for the last completed UTC day. The tool loads one snapshot at a time and compares adjacent days in chronological order. No files are written by this command. Use a trusted local directory. An invalid or missing snapshot aborts the whole window.

Use two UTF-8 columns, one product per line, at most 2 MiB and 50,000 data rows per file. The default columns are `sku` and `stock`. Choose other headers with `--key item --measure quantity`. IDs must be unique and nonblank. Comparisons are case-sensitive, so keep whitespace and leading zeros consistent. Use plain signed decimal quantities with up to 24 whole and 12 fractional digits. Gross limits are nonnegative decimals with the same precision. Removal limits are integers from 0 to 50,000. Empty exports are errors.

## Read the result in an agent

| Exit | Decision | Agent action |
| --- | --- | --- |
| 0 | pass | All current checks passed. Continue only if source and publication checks also pass. |
| 2 | review | Keep the report on hold. Inspect the flagged comparisons under the current rules. |
| 1 | error | Hold. Check options, dates, files and permissions. No partial result is usable. |

Validate both the exit code and the JSON. Missing output, unknown schemas, malformed data and unexpected exits should block publication. For a replay window, the decision covers the entire window. Use one pair for a daily publication decision.

- `summary.would_clear` counts current reviews the proposal would pass. `summary.would_add` counts current passes the proposal would flag. Check both even if hold counts match.
- `checks` contains one entry per comparison in order. Each entry gives both decisions, reason codes and the effect. `gross_limit` means total gains plus total losses exceeded the limit. `removed_limit` counts missing IDs, including those with zero stock.
- The default JSON includes schema and checker versions. It omits source data, dates, filenames, paths, product IDs, header names, measured quantities and thresholds. Decisions and counts can still be sensitive. Review them before sharing.
- Add `--details` to the guard command for **private** normalized limits, row counts and exact aggregate quantities. Keep this output out of shared logs. The receipt does not establish source accuracy, freshness, ownership or a successful integration.

## Preview on an existing daily job

```sh
node examples/stock-watch/daily.mjs /srv/nexus-stock --max-gross 10 --max-removed 0 --try-gross 70 --try-removed 1
```

Both trial flags opt into the preview. The daily job uses the last two completed UTC days. Its output includes dates, the current decision and the proposed effect. The private history record also retains the normalized limits. Measured quantities and product IDs stay out of both. A failed receipt write blocks the job. Protect the history folder and command line from unauthorized access. See [daily setup](README.md#run-daily-on-your-own-machine). Omit both trial flags to keep the original receipt format. No command installs a schedule, changes settings or publishes a report.

## Verify the example

```sh
node --test examples/stock-watch/*.test.mjs
```

The tests use invented data, temporary files and simulated network responses for the existing hosted client. They do not verify live compatibility with another agent.
