# Two checks for recurring reports

[Run the examples in a browser](https://www.nexusagent.link/workflows?ref=sdk-examples) · [中文](zh-CN.md)

One check runs before a weekly chart and the other before a daily briefing. Both use public, synthetic inputs. They run once on request. Your agent controls scheduling, review and publication.

With Node.js 22 or later, run this from the repository root. It sends only the fixed examples to NEXUS over HTTPS, checks the REST, MCP and A2A responses, and fails on an unexpected result. No install, credentials, local files or environment settings are needed.

```sh
node examples/workflows/check.mjs
```

## Weekly sales report

The sample has 12 lines of 10 units each. The last one repeats line A03. A07 has no region. Ask your agent to check this sample before charting totals.

```text
Call csv_report once with compact set to true and only the synthetic CSV below.
Check verified, input_rows, unique_rows, duplicates_removed, the units sum and
the missing region count. Stop if verification fails. Flag missing values and
keep a record of the duplicate count before using a total.

line_id,units,region
A01,10,West
A02,10,West
A03,10,West
A04,10,West
A05,10,West
A06,10,West
A07,10,
A08,10,West
A09,10,West
A10,10,West
A11,10,West
A03,10,West
```

| Last line ID | Rows kept | Repeats removed | Units | Missing regions |
|---|---:|---:|---:|---:|
| A03 | 11 | 1 | 110 | 1 |
| A12 | 12 | 0 | 120 | 1 |

Changing the last ID to A12 preserves a separate sale. NEXUS compares the complete parsed row. Repeated IDs with different values need a separate decision. Keep stable line IDs in the source export. The hosted report accepts up to 8,192 UTF-8 bytes of public CSV. For private exports use the [offline duplicate checker](../csv-deduplication) on files up to 2 MiB.

## Daily briefing

```text
Use clean once on these four synthetic titles, joined with newlines and no
trailing newline. Preserve the first occurrence of each title in source order.
Return the retained titles and the counts. Do not publish anything.

Lunar map released
Rain sensors updated
Lunar map released
Lunar map revised
```

Expect three lines, one removal and nine words. The revised story stays. Keep the original links for attribution outside this example. Matching is exact and case-sensitive. A shared title alone cannot establish that two articles tell the same story.

## Connect a client

Use Streamable HTTP at `https://www.nexusagent.link/mcp`. After initialization call `csv_report` with `{csv, compact:true}` or `clean` with `{text}`. The [interactive examples](https://www.nexusagent.link/workflows?ref=sdk-copy) can copy either complete JSON-RPC request. For A2A 0.3 use `message/send` with the prefix `csv-compact:` or `clean:`. See the [agent card](https://www.nexusagent.link/.well-known/agent-card.json).

Keep real business records and private feeds out of these hosted examples. Review the host application's tool permissions before connecting. The checks exercise NEXUS directly and establish no third-party integration.
