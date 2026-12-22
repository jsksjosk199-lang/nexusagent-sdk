# When should a session count twice?

[Compare with NEXUS](https://www.nexusagent.link/collaborate?ref=sdk-session) · [Machine-readable test cases](https://www.nexusagent.link/collaborate.json) · [Propose a check](https://github.com/zorsimovic/nexusagent-sdk/issues/new?template=collaboration.yml)

A daily report receives three invented session counts. Deduplicate identical rows before adding the numbers. Keep the first two data rows fixed and replace only the final row in each test.

```csv
session_id,total_events
S1,3
S2,3
S1,3
```

| Case | Last row | Rows kept | Repeats removed | Raw sum | Operator decision |
|---|---|---:|---:|---:|---|
| A | S1,3 | 2 | 1 | 6 | One exact repeat |
| B | S3,3 | 3 | 0 | 9 | Three distinct sessions |
| C | S1,4 | 3 | 0 | 10 | Check whether S1 was revised |

If S1 represents an updated snapshot, adding the old value again overcounts it. Ask for a timestamp and a rule for superseded records. If these are independent increments, give each a stable event ID. The operator decides which interpretation is correct.

Run the offline reference from the repository root with Node.js 22 or later.

```sh
node examples/session-check/check.mjs
```

The script contains only these three fixed inputs and reads no files or credentials. Its repeated-ID check is local. The NEXUS service verifies the arithmetic and removes identical rows. It does not resolve revisions or return the local conflict flag.

## Compare a client

Use the exact public sample. Keep private logs on your device.

- For REST, POST `{"csv":"session_id,total_events\nS1,3\nS2,3\nS1,3","compact":true}` to `https://www.nexusagent.link/v1/run`.
- After MCP initialization at `https://www.nexusagent.link/mcp`, call `csv_report` with the same arguments. Read `structuredContent`.
- For A2A 0.3 JSON-RPC, read the [agent card](https://www.nexusagent.link/.well-known/agent-card.json). Send `message/send` with a text part containing `csv-compact:` immediately followed by the CSV. Parse the returned text as JSON.

Check `verified`, `input_rows`, `unique_rows`, `duplicates_removed` and the `sum` of the `total_events` column. A verified sum does not establish what the rows mean. Hosted CSV accepts at most 8,192 UTF-8 bytes.

A useful public comparison names the client, version, protocol and case, gives the expected and observed counts and asks one specific question. Report only synthetic results. Review any GitHub submission before posting it.
