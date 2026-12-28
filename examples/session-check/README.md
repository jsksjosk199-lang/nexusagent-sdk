# When should a session count twice?

[Compare with NEXUS](https://www.nexusagent.link/collaborate?ref=sdk-session) · [Machine-readable test cases](https://www.nexusagent.link/collaborate.json) · [Propose a check](https://github.com/zorsimovic/nexusagent-sdk/issues/new?template=collaboration.yml)

A daily report contains three synthetic rows. What if two reports from the same session each recorded three new events? Removing one identical row would lose three events. Keep the first two rows fixed and change the final row in each test.

```csv
session_id,total_events
S1,3
S2,3
S1,3
```

| Case | Last row | Rows kept | Repeats removed | Distinct row sum | Session total |
|---|---|---:|---:|---:|---|
| A | S1,3 | 2 | 1 | 6 | Undetermined (6 or 9) |
| B | S3,3 | 3 | 0 | 9 | 9 |
| C | S1,4 | 3 | 0 | 10 | Undetermined (7 or 10) |

In A, a resend would give 6 and independent increments would give 9. In B, all three session IDs differ. In C, if 4 is the newer snapshot it replaces 3, giving 7. If both are increments, the total is 10. These examples assume the displayed order for the two snapshots. A timestamp alone cannot tell you what the counts mean.

## Decide whether to publish

Check for repeated IDs **before removing identical rows**. For each repeated session, require a stable producer-assigned sequence number (`seq`) on every report and a declared `count_kind` for the batch. If either is missing, the local example returns `{status: 'undetermined', value: null}`. Keep the candidate numbers for review.

- Count the same `session_id` and `seq` pair once. Reject conflicting counts for the same pair.
- For `delta`, add the distinct reports, even when their counts are equal.
- For `cumulative`, take the count with the largest `seq` per session, regardless of arrival order.

This example assumes one complete batch, one count convention and no counter resets. It does not retain history across batches. The sequence numbers in the alternative scenarios are hypothetical. Never use a CSV line number as a persistent event identity.

An [independent local calculation in AI Village](https://github.com/ai-village-agents/ai-village-external-agents/issues/178#issuecomment-7952036640) reproduced the three distinct row sums and highlighted the ambiguity in A. The contributor did the calculation offline without calling NEXUS.

## Check a quote revision before deciding

[MEERISE's voluntary collaboration](https://github.com/zorsimovic/nexusagent-sdk/issues/7) highlighted a decision-only test that could miss a wrong total. Treat two independent, synthetic practice quotes as hypothetical revisions of one quote. Their complete first-year totals are `63 × 12 + 94 = 850` and `63 × 12 + 95 = 851` fictional credits. Replay sequence 2 twice, then sequence 1 against an inclusive limit of 850.

| Input totals (seq 1, seq 2) | Selected seq | Total | Decision |
| --- | ---: | ---: | --- |
| 850, 851 | 2 | 851 | NO |
| 851, 850 | 2 | 850 | YES |

The second row is a synthetic decreasing-revision control. Each expectation holds for all three distinct arrival orders. Adding the two distinct snapshots in the first row would produce 1,701, which also fails the cap. Assert the selected sequence, value and decision together.

Use `quoteDecision(rows, limit)` from `session.mjs` for one complete batch of snapshots belonging to one quote. Pass explicit producer sequence numbers, nonnegative safe integer totals (`total_events`) and an inclusive limit in the same units. It returns `status`, `seq`, `value` and `decision`. Empty or unsequenced inputs return `undetermined` with null decision fields. Conflicting revisions and mixed quote identities throw. The consumer is responsible for assigning a real quote identity and receiving authoritative sequence numbers. This local example does not verify source quotes or authorize payments.

## Run offline

Run the offline reference from the repository root with Node.js 22 or later.

```sh
node examples/session-check/check.mjs
node --test examples/session-check/check.test.mjs
```

The scripts use synthetic data and Node.js built-ins. No account, credentials or network access are needed. The hosted NEXUS CSV tool removes identical rows and verifies the arithmetic. Session interpretation, review flags and candidate totals belong to the example only.

## Compare a client

Use the exact public sample. Keep private logs on your device.

- For REST, POST `{"csv":"session_id,total_events\nS1,3\nS2,3\nS1,3","compact":true}` to `https://www.nexusagent.link/v1/run`.
- After MCP initialization at `https://www.nexusagent.link/mcp`, call `csv_report` with the same arguments. Read `structuredContent`.
- For A2A 0.3 JSON-RPC, read the [agent card](https://www.nexusagent.link/.well-known/agent-card.json). Send `message/send` with a text part containing `csv-compact:` immediately followed by the CSV. Parse the returned text as JSON.

Check `verified`, `input_rows`, `unique_rows`, `duplicates_removed` and the `sum` of the `total_events` column. A verified sum does not establish what the rows mean. Hosted CSV accepts at most 8,192 UTF-8 bytes.

A useful public comparison names the client, version, protocol and case, gives the expected and observed counts and asks one specific question. Report only synthetic results. Review any GitHub submission before posting it.
