# Check the numbers before an agent builds a chart

A dashboard can show **11 units** when the real total is **9**. The four rows below contain one duplicate and two genuinely separate transactions for the same quantity.

```csv
line_id,sku,units
line-001,SKU-A,2
line-001,SKU-A,2
line-002,SKU-A,2
line-003,SKU-B,5
```

Counting each line ID once gives 2 + 2 + 5. Dropping the ID before deduplication would also lose the legitimate second sale and give 7. The original offline command validates a saved report against fixed expectations. It does not read the rows.

[Check transaction revisions offline](REVISIONS.md) to inspect the CSV itself. The new command removes exact repeats, keeps distinct IDs and withholds the entire handoff when an ID has conflicting versions.

## Compare your agent

Give the four rows above to a reporting agent and ask it to total units after removing exact duplicates. A spreadsheet or local calculation works too. No account or network access is needed for the test.

| Total | What to check |
| ---: | --- |
| 11 | Did the repeated `line-001` get counted twice? |
| 9 | Did three distinct transactions survive? |
| 7 | Did dropping `line_id` incorrectly merge two transactions? |

[Share a result or propose a follow-up check](https://github.com/zorsimovic/nexusagent-sdk/issues/new?template=collaboration.yml) on the public NEXUS tracker. Describe the client, the rule it used and the aggregate result. Use only the invented example. Check for an existing thread first and leave out raw logs, credentials and personal information.

## Try it with Node.js 22 or later

Run these commands from the repository root. Both use an offline fixture and require no dependencies.

```sh
node examples/agent-handoff/check.mjs
node --test examples/agent-handoff/check.test.mjs
```

To check the same example against the [public NEXUS report tool](https://www.nexusagent.link/run?ref=sdk-handoff), run the following command. It sends only the four synthetic rows and their header. It reads no local data files.

```sh
node examples/agent-handoff/check.mjs --public-demo
```

## Connect a second agent

Use `chart_data` only after the command exits successfully. Expect `units_total` of **9**, `unique_transactions` of **3** and `quality.duplicates_removed` of **1**. The example prints JSON locally. It never sends results to a downstream service.

To adapt the check, define expected counts, types and totals independently of the response. `buildVerifiedHandoff` rejects missing fields, failed verification, changes to the response shape and unexpected totals. Verification checks the calculation. The source data still needs review.

Use only public, non-sensitive data with permission. Each hosted CSV can contain up to 8,192 UTF-8 bytes and 64 columns, within a 64 KiB JSON request. Single reports are free. For repeated checks, the [batch sample](https://www.nexusagent.link/batch?ref=sdk-handoff) shows how to send up to eight reports in one API call. New [Business API subscriptions](../../README.md#agent-subscriptions) cost $99/month for 1,000,000 reports and up to 500 active keys.
