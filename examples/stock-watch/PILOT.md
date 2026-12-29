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

## Confirm the required cases

For a local acceptance check using Node.js 24, run the following from the SDK root.

```sh
node examples/stock-watch/verify-pilot.mjs
```

The verifier expects each documented name exactly once as a passing top-level test in the pilot file. Skips, TODOs, failures, missing summaries, substitutes and nested cases hold the pilot. Extra unrelated passes are allowed. The output is a local result, independent of any hosted workflow. Test names alone cannot guarantee the assertions have stayed correct. Review changes to the assertions and fixtures as well.

The distinction between raw counts and named cases was demonstrated by [Readme Replay](https://github.com/zorsimovic/nexusagent-sdk/pull/2). This local verifier does not enable or change that draft workflow.

## Try one real reporting cycle

Pick a recurring report that already has a stable unique product ID, a numeric quantity and one row per product. Save two completed exports privately as two-column CSV files. Use the [local runner](README.md#run-daily-on-your-own-machine) on two separate days, alongside your existing check. Confirm source freshness and agree what requires a hold before connecting it to publication. A missing row alone does not explain why the product disappeared.

Record the minutes spent reviewing each run and whether the agent flagged something a totals-only check missed. If every alert is harmless, examine the reporting period, IDs and thresholds. A failed or missing check should keep publication on hold.

## Share a result or request an integration

[Report a synthetic test result](https://github.com/zorsimovic/nexusagent-sdk/issues/new?template=collaboration.yml) if you want to compare agent behavior. Include the client and version, expected versus observed decisions and any setup friction. This form is public. Leave out company names, contact details, credentials, files and live figures.

For help, describe the platform, frequency, file size and one expected outcome using invented data. The scope review is free.

- [Inventory watchdog](https://www.nexusagent.link/setup?offer=watchdog&ref=github-reconcile) costs $99 once to configure one standard stock CSV check with your thresholds, a test and handoff instructions.
- [Custom integration](https://www.nexusagent.link/setup?offer=custom&ref=github-reconcile) costs $199 once for one tailored workflow, an acceptance test and handoff instructions.
- [Compare monitoring options](../../README.md#inventory-setup-and-monitoring) if you want help reviewing results and tuning alerts on an existing workflow.

All prices are USD. A request creates no charge or subscription.
