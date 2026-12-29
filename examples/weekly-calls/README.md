# Weekly call report for one location

Which calls turned into bookings? This offline NEXUS example checks a synthetic week of **already classified** calls. Two records are retries. Counting every record would inflate both bookings and lost jobs.

## Verified in n8n

We imported the workflow into an isolated local n8n 2.50.19 installation and executed both cases with the n8n CLI. The normal run returned 10 calls and 4 bookings. The conflicting replay stopped the report with a call ID error. This tests the JavaScript nodes on synthetic records. The example expects classifications from an upstream system.

[Ask for a scope review](https://www.nexusagent.link/setup?offer=custom&ref=weekly-calls) for a one-time $199 integration. Choose **Other** for n8n. Describe one report using invented fields and include the expected action when records conflict. A review is free. No customer logs or call recordings are needed.

## Try it from the SDK root

With Node.js 22 or later, run these commands separately. No packages or credentials are needed.

```sh
node examples/weekly-calls/demo.mjs
node examples/weekly-calls/demo.mjs --conflict
node --test examples/weekly-calls/check.test.mjs
```

- **Pass, exit 0.** 12 records become 10 calls. Of 8 real jobs, 4 booked, 3 did not and 1 has an unknown outcome. Price explains one loss, no available slot explains another and one lacks a reason. One additional call was unrelated and one is unclassified.
- **Hold, exit 2.** The last replay now contradicts the first booking. The entire report stops. Correct the source before running again.

The CLI executes the JavaScript from both Code nodes with a local stand-in for n8n's input. It tests the logic offline. It does not run n8n. Review the JSON before execution and use only the bundled workflow.

## Try in n8n

[Import](https://docs.n8n.io/workflows/export-import/) [weekly-calls.json](weekly-calls.json), run it manually, then inspect **Weekly owner report**. To see the failure, change the first declaration in **Synthetic calls** to `const conflict = true;` and rerun. The report node stops on error.

The example assumes a complete export for location A covering December 14–20, 2026, using local calendar dates. One call ID represents one final snapshot. An exact replay counts once per batch. A different ID counts separately. Unknowns remain visible. A pass checks consistency only. It cannot verify missing events or an upstream classification.

Keep examples synthetic. The workflow uses no recordings, customer details, CRM connections, network requests or messages. It stores no retry history across runs.
