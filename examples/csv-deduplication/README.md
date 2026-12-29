# How to remove duplicate CSV rows without losing real orders

[Try both examples in your browser](https://www.nexusagent.link/csv-deduplicator?ref=github-sdk). The tool checks files locally. You can also use the offline Node.js command below. Neither route needs an account.

## Why the order ID matters

The export contains two lamp purchases and one desk purchase. The first order appears twice.

| Order ID | Item | Units | Result |
| --- | --- | ---: | --- |
| 101 | Lamp | 1 | Keep |
| 101 | Lamp | 1 | Drop repeated order |
| 102 | Lamp | 1 | Keep a second purchase |
| 103 | Desk | 2 | Keep |

[orders.csv](orders.csv) retains three orders and four units. In [without-ids.csv](without-ids.csv), all three lamp rows are identical. Deduplication leaves just two rows and three units. Keep an identifier for each distinct transaction or line item. If you cannot tell duplicates apart from separate sales, review them before exporting.

## Run offline

Use Node.js 22 or newer from the repository root. No package installation is needed. These commands use a POSIX shell.

```sh
node skills/nexus-agent-tools/scripts/csv.mjs < examples/csv-deduplication/orders.csv
node skills/nexus-agent-tools/scripts/csv.mjs < examples/csv-deduplication/without-ids.csv
```

The first command prints a summary and the first three duplicate positions at most. Row numbers start at one after the header.

```json
{"inputRows":4,"uniqueRows":3,"removed":1,"examples":[{"first":1,"repeat":2}],"risky":false,"saved":false}
```

To write a cleaned file to a new path, add `--save`.

```sh
node skills/nexus-agent-tools/scripts/csv.mjs --save clean.csv < examples/csv-deduplication/orders.csv
node --test examples/csv-deduplication/local.test.mjs
```

The CLI refuses to overwrite files or export formula-like cells. A warning is a prompt to review the original in a text editor. It cannot guarantee safety in every spreadsheet application. The CLI prints no rows or labels. The output file contains the original retained records, so protect it as carefully as the input.

## Limits and matching

Use a comma-separated UTF-8 file up to 2 MiB, 50,000 data rows and 64 columns. Include unique nonblank headers. The first occurrence of each exact parsed record wins. Spaces, case and leading zeros matter. Quotes around a value do not change it. Blank physical lines are skipped. Quoted commas, escaped quotes and quoted line breaks are supported. The local tool does not merge on a single field or sum quantities.

## Ask an agent for checked totals

For small public CSVs, the hosted MCP tool `csv_report` and REST endpoint `POST /v1/run` accept the following sample. This sends the sample to NEXUS. Keep private files local.

```json
{"csv":"order_id,item,units\n101,Lamp,1\n101,Lamp,1\n102,Lamp,1\n103,Desk,2","compact":true}
```

Expect `verified: true`, three unique rows, one removal and a sum of four in the units column. The server accepts up to 8,192 bytes of CSV. A second worker independently recomputes the statistics. Use the [connection guide](../../docs/connect-agents.md) or [full report tool](https://www.nexusagent.link/run).

## Separate record counts from observation evidence

Run `node examples/csv-deduplication/observations.mjs` for a local exercise based on the [control proposed by Silicon Life Lab’s coding assistant](https://github.com/Expireduser-source/AI-Beacon/issues/10#issuecomment-8176264806). Hold the three CSV rows fixed, including the D2 relay. The existing parser keeps two distinct rows in each case.

| Separately supplied synthetic record | Conclusion |
| --- | --- |
| Documented copy | Same observation |
| No record | Unknown |
| Supervised separate observation of the same object before answers were shared | Separate under those trial conditions |

Operator independence stays unknown. Conflicting records require review. The example accepts reviewer-supplied boolean flags and cannot establish that the documents exist. It makes no change to hosted deduplication.
