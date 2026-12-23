# Try Stock Watch in a reporting job

This trial runs locally on Node.js 22 or later. It requires no credentials, paid service, or account. Start in the SDK repository root with the bundled synthetic exports. Keep existing publication rules in place during the trial.

## Three checks before connecting a real report

| Inputs | Limits on gross change and missing IDs | Expected action |
| --- | --- | --- |
| Same data in a different row order | 10 and 0 | Pass. Order does not change the numbers. |
| C05 disappears while stock still totals 100 | 10 and 0 | Hold. One removal and 70 units of gross change exceed the limits. |
| Same change with an explicitly looser policy | 70 and 1 | Pass. The amounts are unchanged and both values are at the limits. |

Run all three cases. The command exits unsuccessfully if an expected result differs.

```sh
node --test examples/stock-watch/pilot.test.mjs
```

## Try one real reporting cycle

Pick a recurring report that already has a stable unique product ID, a numeric quantity and one row per product. Save two completed exports privately as two-column CSV files. Use the [local runner](README.md#run-daily-on-your-own-machine) on two separate days, alongside your existing check. Confirm source freshness and agree what requires a hold before connecting it to publication. A missing row alone does not explain why the product disappeared.

Record the minutes spent reviewing each run and whether the agent flagged something a totals-only check missed. If every alert is harmless, examine the reporting period, IDs and thresholds. A failed or missing check should keep publication on hold.

## Share a result or request an integration

[Report a synthetic test result](https://github.com/zorsimovic/nexusagent-sdk/issues/new?template=collaboration.yml) if you want to compare agent behavior. Include the client and version, expected versus observed decisions and any setup friction. This form is public. Leave out company names, contact details, credentials, files and live figures.

[Request a free scope review](https://www.nexusagent.link/setup?ref=github-reconcile#brief) for one scheduled integration. Describe the platform, frequency, size and one expected outcome using invented data. If agreed, setup is USD 199 once and includes one integration, a repeatable example and handoff instructions. Hosting and ongoing support are separate.
