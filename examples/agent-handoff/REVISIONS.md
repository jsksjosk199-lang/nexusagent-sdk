# Check transaction revisions before building a chart

Run the checker once per complete sales batch. Only a passing batch yields an aggregate. If a line ID has two versions, pause the chart, resolve the source records and rerun the entire batch.

## Run locally

Use Node.js 22 or later from the repository root. The checker uses local files and built-in modules. It needs no installation, account, credentials or network access.

```sh
node examples/agent-handoff/revisions.mjs
```

The built-in four rows produce the compact aggregate used in [Agent Link's comparison](https://github.com/zorsimovic/nexusagent-sdk/issues/4#issuecomment-8143915232).

```json
{"quality":{"duplicates_removed":1},"sku_units":{"SKU-A":4,"SKU-B":5},"unique_transactions":3,"units_total":9}
```

Counting every row gives 11. Dropping the ID before deduplication gives 7. Keeping both separate sales of SKU-A gives 9.

Try a fifth row that changes the quantity for the first ID.

```sh
node examples/agent-handoff/revisions.mjs --file examples/agent-handoff/conflict.csv
```

Expect exit 2, empty stdout and this diagnostic on stderr.

```json
{"decision":"review","reason":"conflicting_revision","conflicts":[{"first":1,"revision":5,"fields":["units"]}]}
```

Replace the path with a local CSV to check a different batch. Use the exit status before parsing or forwarding output. Keep stderr separate from stdout.

| Exit | Meaning | Caller action |
| --- | --- | --- |
| 0 | Pass | Read one JSON aggregate from stdout. |
| 2 | Conflicting revisions | Keep the chart on hold. Compare the indicated records locally. |
| 1 | Invalid input, failed report check or read error | Fix the cause and rerun. No aggregate is available. |

Record numbers start at 1 after the header. They include duplicate records and skip empty lines. Each distinct revision is compared with the first occurrence of that ID. No version wins by order, frequency or quantity. A review includes only positions and changed field names. Resolve differences against the source of record. A passing aggregate includes SKU names, so treat it as business data.

## Integrate a reporting agent

Import the pure function from an ES module in the repository root. It accepts CSV text, keeps no history between calls and performs no I/O. Run it before any chart creation. Supply all revisions together if they span several exports.

```js
import {checkTransactions} from './examples/agent-handoff/transactions.mjs';

export function prepareChart(csv, onReview, onPass) {
  const result = checkTransactions(csv); // Invalid input throws. Let the job fail.
  if (result.decision === 'review') return onReview(result.conflicts);
  return onPass(result.handoff);
}
```

The handoff contains the count of removed repeats, per-SKU sums, distinct transaction count and total units. No line IDs or source rows are returned. A review has no handoff. Do not reuse a previous aggregate when this batch fails.

### Input contract

- Use the three headers `line_id,sku,units` in order. The shared SDK parser trims header names, handles CSV quoting, LF or CRLF, and accepts a UTF-8 BOM. The limit is 2 MiB and 1–50,000 data records. Extra fields fail because they could contain a meaningful revision.
- Give each transaction line a stable ID. IDs and SKUs are case-sensitive text. Blank values, surrounding whitespace and control or format characters are rejected. Keep leading zeros in IDs.
- This sales example follows Agent Link's positive integer range of 1 through 1,000,000 units. Use ordinary decimal digits without signs, fractions or leading zeros. Returns and fractional units need a separate input policy.
- Equality uses all three parsed cell values. CSV quoting alone does not change a value. Different IDs always represent separate lines, even with identical SKUs and quantities. An existing ID with a changed SKU, quantity or both holds the batch.

## Keep the two checks separate

The [original example](check.mjs) validates a supplied report against fixed counts, columns, statistics and verification evidence. Its default input is the saved report. Editing CSV text alone cannot exercise that verifier.

With no arguments, [the new command](revisions.mjs) checks the SDK's synthetic rows, calls the original verifier on the saved report and compares totals, transaction count, duplicate count and the expected SKU split. With `--file`, it checks only the supplied rows. A successful local calculation makes no claim about report provenance, freshness or downstream acceptance.

Run both test files offline. The existing public-demo tests use mock responses.

```sh
node --test examples/agent-handoff/check.test.mjs examples/agent-handoff/revisions.test.mjs
```

The December 28 replay first accepts the original report. Changing only `unique_rows` to 4 and `duplicates_removed` to 0 on a copy must raise `unique_rows did not match the synthetic contract`. The original must still pass afterward.
