# Compare two CSV snapshots through three agent interfaces

This example sends two invented CSV snapshots through REST, Streamable HTTP MCP and A2A 0.3. It uses only Node.js built-ins. The first row keeps a stock count of 2; the second changes from 1 to 5 even though the after file reorders its columns.

To run the fixed public demo with no login or API key:

```sh
node examples/csv-diff/check.mjs --public-demo
```

This explicit mode contacts only `https://www.nexusagent.link` and sends immutable synthetic CSV strings embedded in the script. It does not read these fixture files or any user file. Redirects are rejected. Passing the public URL as an argument is not an alternative: ordinary URL arguments remain restricted to loopback HTTP.

The snapshots use `id` as the unique key. Their headers are deliberately reordered. Expect one added row, one removed row, one changed row and two unchanged rows. The changed `stock` field is column 3 in the **before** header. The service returns the details in changed, added, removed order for this sample.

## Run against a local service

Use Node.js 22 or newer. Start the NEXUS web service locally, then pass its loopback origin:

```sh
node examples/csv-diff/check.mjs http://127.0.0.1:8787
```

The script prints three PASS lines after REST, MCP and A2A return the same validated result. Local mode reads only [before.csv](before.csv) and [after.csv](after.csv).

## Run the self-contained tests

```sh
node --test examples/csv-diff/check.test.mjs
```

The tests start an ephemeral loopback server, check all three interfaces, mock the fixed public origin, require `redirect: "error"`, and validate the response contract. They make no external request.

## Contract checked by the example

- `POST /v1/diff` receives `{before, after, key}`.
- MCP initializes a Streamable HTTP session, then calls `csv_diff` with the same object.
- A2A `message/send` receives one text part containing `diff:` followed by the compact JSON object.
- The result contains no raw cell values. Row positions are one-based after the header; changed columns are one-based in the before-header order.
- Totals are exact even when `changes` is capped at 100 entries and `truncated` is true.

The hosted comparison accepts public CSV strings of at most 8,192 UTF-8 bytes each, at most 64 columns and at most 64 KiB of JSON. Blank or duplicate IDs and mismatched schemas are errors. It has no independent second worker; the existing `csv_report` retains its separate verification step.
