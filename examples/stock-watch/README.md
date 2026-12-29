# Check stock movement before publishing a report

Two exports each total 100 units. Product C05 disappears and D09 appears. Across all products, increases of 35 offset decreases of 35. A totals-only check misses 70 units of gross change.

Use Node.js 22+ from the SDK repository root. No packages, account or credentials are needed.

## Try it privately

```sh
node examples/stock-watch/check.mjs examples/stock-watch/before.csv examples/stock-watch/after.csv --local --max-gross 10 --max-removed 0
```

Expect exit 2 and a JSON decision of `review`. The gross movement exceeds 10 and one SKU disappeared. Rerun with `--max-gross 70 --max-removed 1` to see exit 0 and `pass` on the same files. The limits are inclusive and both default to zero. Set your operating rules before automating.

`--local` computes exact signed decimal changes on the device. Its output includes aggregate quantities and counts. Treat them as private. To inspect individual SKUs, open the [local browser tool](https://www.nexusagent.link/reconcile).

Run this check yourself for free or [request a $99 one-time setup](https://www.nexusagent.link/setup?offer=watchdog&ref=github-reconcile) for one standard stock CSV check, thresholds, a test and handoff instructions. For custom workflows or ongoing reviews, [compare services](../../README.md#inventory-setup-and-monitoring). Use only invented examples for the free scope review.

| Mode | Behavior | Limit per CSV |
| --- | --- | --- |
| No mode flag | Offline input validation only. Returns `preview`. | 8,192 bytes |
| `--local` | Full comparison without network access | 2 MiB, 50,000 data rows |
| `--send-public` | Send both public CSVs to NEXUS and verify the returned summary locally | 8,192 bytes |

Choose only one mode. Use two-column UTF-8 files with a header and at least one record. Put each record on its own line. CSV quoting, doubled quotes and reordered columns work. Extra columns, blank IDs and duplicate IDs fail the check. The key (default `sku`) is an exact string, so `01` and `1` are distinct. The measure (default `stock`) accepts plain signed decimals with up to 24 whole and 12 fractional digits. Use `--key item --measure quantity` to select different headers.

## Preview different limits

[Compare current and proposed rules](REPLAY.md) on the same exports. Use a standalone offline browser file, a one-off command or a daily preview. A proposed pass cannot override a current hold.

## Run daily on your own machine

1. Export the last two completed **UTC** days into a private directory outside this repository. Use one file per day named `YYYY-MM-DD.csv`. For a run on January 3, 2027 UTC, supply `2027-01-01.csv` and `2027-01-02.csv`. Finish writing each file before the job starts, ideally by renaming a completed temporary file.
2. Run the command below after export and before publication. Replace the directory with your actual path. The daily runner always compares locally and rejects upload flags.
3. Only publish on exit 0 and `decision` equal to `pass`. Configure your scheduler to alert on nonzero exits. Validate source freshness separately. A correctly named file could still contain stale or incorrect data.

```sh
node examples/stock-watch/daily.mjs /srv/nexus-stock --max-gross 10 --max-removed 0
```

| Exit | JSON decision | Action |
| --- | --- | --- |
| 0 | pass | Continue if other publication checks pass. |
| 2 | review | Hold the report and check changed SKUs. |
| 1 | error | Hold the report and inspect dates, inputs and receipt permissions. |
| 0 | preview | Input validation only. Keep publication on hold. Only the single-check CLI can return this. |

The daily job rejects duplicate flags and two dates backed by the same file identity. Both daily modes check for size or timestamp changes during each read. Separately saved copies with identical contents remain allowed. These checks cannot prove source freshness.

The daily job prints one JSON summary to stdout and a concise **HOLD** alert to stderr on review or error. It saves a new file in the input directory's `history/` folder for each check, including failed comparisons when writable. By default, receipts contain the UTC timestamp, two dates, decision and reason codes or a generic error. They omit stock totals, IDs, file paths and input rows. The job refuses to overwrite a receipt and fails closed if it cannot record the check. Use an owner-only directory. On Unix the runner creates the history directory with mode 0700 and the files with mode 0600. Apply private access controls on Windows. Rotate receipts and logs according to your retention policy.

[Example cron entry](schedule.cron) runs at 06:00 in the host time zone. Adapt it to your environment. Cron records alerts in a private local log in this example. It sends no messages. For an existing CI job, this optional shell step writes only the decision category to its job summary and preserves the exit code. Check who can view the summary first. Keep private input on a trusted runner outside the repository.

```sh
status=0
node examples/stock-watch/daily.mjs /srv/nexus-stock --max-gross 10 --max-removed 0 >/dev/null 2>&1 || status=$?
case "$status" in
  0) decision=PASS ;;
  2) decision='HOLD for review' ;;
  *) decision='HOLD on error' ;;
esac
printf 'NEXUS Stock Watch | %s\n' "$decision" >> "$GITHUB_STEP_SUMMARY" || exit 1
exit "$status"
```

The tools run once. They do not install a schedule, rotate stock files, update inventory or publish reports.

## Optional hosted check for public samples

Use `--send-public` only with public or synthetic data you have permission to send. It transmits both files, including their IDs and measures, to `https://www.nexusagent.link/v1/reconcile` once over HTTPS. The client rejects redirects and times out after 20 seconds. It independently computes the expected counts, totals, changes and decision from the inputs. An inconsistent response blocks publication.

```sh
node examples/stock-watch/check.mjs examples/stock-watch/before.csv examples/stock-watch/after.csv --max-gross 10 --max-removed 0 --send-public
```

The free endpoint needs no paid key. To measure repeat usage on your own public jobs, optionally [register a client](https://www.nexusagent.link/agents#register) for `csv_reconcile` over REST and store `NEXUS_AGENT_TOKEN` in your runner's secret store. Only an explicit hosted run sends the token in the `X-Nexus-Agent-Token` header. An `attribution` value of `unmatched` means the service could not match the optional token. Check its scope, expiry and storage mode. Bundled examples and local runs do not earn activity credit.

Run `node --test examples/stock-watch/check.test.mjs` for offline tests. See the [three-protocol example](../reconcile) for REST, MCP and A2A comparisons.
