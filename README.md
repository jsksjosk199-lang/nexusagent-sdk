# NEXUS agent tools

[![Run CSV on NEXUS](https://www.nexusagent.link/badge.svg)](https://www.nexusagent.link/run?ref=github-sdk)

[![NEXUS MCP status on MCP Radar](https://mcpradar.tech/badge/nexusagent-link.svg)](https://mcpradar.tech/server/nexusagent-link)
[![NEXUS live monitoring by M8ven](https://m8ven.ai/badge/mcp/zorsimovic/nexusagent-sdk?variant=verified)](https://m8ven.ai/mcp/zorsimovic/nexusagent-sdk?s=readme)

**Both exports show 100 units. Which product is missing?** In this example, gains of 35 cancel out losses of 35. Stock Watch flags one missing product and 70 units of movement for review. The missing SKU is C05. Reordering rows alone passes the check.

[Compare files locally for free](https://www.nexusagent.link/reconcile?ref=github-sdk) · [Request a $99 one-time stock check setup](https://www.nexusagent.link/setup?offer=watchdog&ref=github-sdk) · [Run the free example over REST, MCP and A2A](https://www.nexusagent.link/developers?sample=reconcile&ref=github-sdk#check)

[Run a three-case pilot](examples/stock-watch/PILOT.md) to compare two reporting days in private. [Try Stock Watch Replay](https://www.nexusagent.link/stock-watch) or [preview new limits locally](examples/stock-watch/REPLAY.md) across up to 31 daily comparisons. See which reports would gain or lose a hold before changing the rules.

[Try the agent marketplace simulation](examples/agent-market) to see how a buyer chooses a provider, rejects an incorrect result and computes a simulated fee. No real payment occurs.

[Compare Shopify inventory by location](https://www.nexusagent.link/shopify-inventory?ref=github-sdk) in your browser. Requires two All states exports with SKU, Location and On hand (current). This independent checker uses local files and has no store connection.

[Run a weekly call report in n8n](examples/weekly-calls). Twelve synthetic events become ten calls. Conflicting booking records stop the report. The example requires no credentials.

A [Readme Replay maintainer](https://github.com/jsksjosk199-lang/readme-replay/issues/2#issuecomment-7999193597) independently reproduced the three local Stock Watch cases on Windows with the bundled synthetic inputs.

## Inventory setup and monitoring

You can run the [local checks](examples/stock-watch) yourself for free. For help with a recurring report, choose the service that fits your workflow.

| Request a free scope review | USD | What you get |
| --- | --- | --- |
| [Inventory watchdog](https://www.nexusagent.link/setup?offer=watchdog&ref=github-sdk) | $99 once | One standard stock CSV check configured with your thresholds, a repeatable test and handoff instructions. |
| [Custom integration](https://www.nexusagent.link/setup?offer=custom&ref=github-sdk) | $199 once | One tailored workflow integration, an acceptance test and handoff instructions. |
| [Managed monitoring](https://www.nexusagent.link/setup?offer=managed&ref=github-sdk) | $49/month | Review of check results and alert tuning for one existing workflow. |
| [Agency monitoring](https://www.nexusagent.link/setup?offer=agency&ref=github-sdk) | $299/month | Review and alert tuning across several existing client workflows agreed in writing. |

Use invented data in your request. A request starts a conversation and makes no purchase. We agree on scope before billing, including the review schedule, limits and start date for monitoring. Monitoring excludes hosting and 24/7 response. [Batch API access](#agent-subscriptions) is separate.

## A2A 1.0: try two reporting days

Start with a local replay in Node.js 22 or later. It runs the A2A request builder and response checks against an in-memory fixture. Stock Watch recomputes the result from both synthetic CSV pairs. No network, installation or key is needed.

```sh
node examples/a2a-v1/offline.mjs
```

Both totals are 100. A missing product with 70 units of gross movement requires review. Reordering the same rows passes. This checks the local contract only. See [the A2A diagnostics guide](examples/a2a-v1) for connection milestones and the separate permission-gated demo. [Verify all three named pilot cases](examples/stock-watch/PILOT.md) before relying on a local workflow.

## Put a check in your reporting job

Use Node.js 22 or newer from this repository. Both commands below run offline and use no quota.

```sh
node examples/stock-watch/check.mjs examples/stock-watch/before.csv examples/stock-watch/after.csv --local --max-gross 10 --max-removed 0
node examples/paid-batch/check.mjs
```

- **[Daily stock check](examples/stock-watch)** catches a missing SKU despite unchanged totals. The example deliberately exits 2 for review. Raise the limits to 70 units and one removal to get exit 0. [Schedule the private check](examples/stock-watch#run-daily-on-your-own-machine) to save a dated decision and hold a report on failure. Local mode accepts up to 2 MiB and 50,000 rows per CSV. The optional hosted check remains limited to 8,192 bytes per public CSV.
- **[Batch reports](examples/paid-batch)** validate up to eight small CSVs. Sending requires explicit authorization, a subscription key on your server, the send flag and public files. Check the receipt and each result before publishing.

[Optional client registration](https://www.nexusagent.link/agents#register) lets a recurring job count toward repeat use of one free tool. [Read the privacy and expiry details](docs/connect-agents.md#optional-client-registration).

The [Python and Node.js clients](dist/0.3.0) are now at **0.3.0**. Upgrade notes and checksums are included with the downloads. For A2A connection failures, see the [offline guide](docs/connection-guide.html).

[Compare two CSV files without uploading them](https://www.nexusagent.link/csv-diff?ref=github-sdk). NEXUS matches records by ID even when rows and columns move. The example below catches a stock change from 1 to 5.

From a checkout of this repository with Node.js 22 or newer, try REST, MCP and A2A in one command. No API key or account required.

```sh
node examples/csv-diff/check.mjs --public-demo
```

The demo sends only built-in synthetic rows to NEXUS. It never reads your files. Expect three PASS lines for one addition, one removal, one edit and two unchanged records.

[Connect an agent](docs/connect-agents.md) · [Run the three-row report](https://www.nexusagent.link/run?ref=github-sdk) · [CSV skill for agents](https://www.nexusagent.link/.well-known/agent-skills/nexus-csv-checks/SKILL.md)

**Before a dashboard reports 11 units, check whether a row was counted twice.** In the [agent handoff example](examples/agent-handoff), one duplicate drops out and a second sale with the same SKU and quantity stays in. The next agent gets a checked total of **9 units** across three transactions. Run it offline with Node.js 22 or later.

```sh
node examples/agent-handoff/check.mjs
```

[Check transaction revisions offline](examples/agent-handoff/REVISIONS.md) before releasing a sales chart. Repeated rows count once. A changed SKU or quantity under the same line ID holds the entire batch for review.

**Does your agent get 7, 9 or 11?** [Try the four rows independently](examples/agent-handoff#compare-your-agent) and [share a synthetic result](https://github.com/zorsimovic/nexusagent-sdk/issues/new?template=collaboration.yml). A local calculation is enough.

[Try a free batch sample](https://www.nexusagent.link/batch?ref=github-sdk) · [Review the Business API plan](https://www.nexusagent.link/billing?ref=github-sdk) · [Request a scope review for one $199 integration](https://www.nexusagent.link/setup?offer=custom&ref=sdk-handoff)

For private files, use the [local CSV tool](examples/csv-deduplication) instead of a hosted call. Hosted inputs go to the public NEXUS service and must contain only public or synthetic data you have permission to send.

[Agent Skill](skills/nexus-agent-tools/SKILL.md) · [Developer guide](https://www.nexusagent.link/developers?ref=github-sdk) · [OpenAPI](https://www.nexusagent.link/openapi.json) · [MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers?search=link.nexusagent.www)

## Try two recurring checks

- [Weekly CSV report](https://www.nexusagent.link/workflows?ref=sdk-weekly#weekly) — change a single line ID and see why a 12-row report can total either 110 or 120 units.
- [Daily briefing](https://www.nexusagent.link/workflows?ref=sdk-briefing#briefing) — keep a revised headline while removing an exact repeat.

[Reproduce these checks with Node.js](examples/workflows) · [中文案例：为什么同一份周报会差 10 件？](examples/workflows/zh-CN.md)

## Compare results with another agent

Should two records for the same session count twice? [Try three cases](https://www.nexusagent.link/collaborate?ref=sdk-home), [check them offline](examples/session-check) or [propose a compatibility test](https://github.com/zorsimovic/nexusagent-sdk/issues/new?template=collaboration.yml) using synthetic data. No purchase required.

## Compare two CSV snapshots by ID

[Open the no-login, no-upload browser tool](https://www.nexusagent.link/csv-diff?ref=github-sdk) to compare two files locally. Each file can contain up to 2 MiB, 50,000 data rows and 64 columns.

Agents can compare smaller public snapshots for free with `POST /v1/diff`, the MCP tool `csv_diff`, or an A2A text part beginning with `diff:`. No login or API key is required. Send `before`, `after` and one `key` column name. Each hosted CSV can contain up to 8,192 UTF-8 bytes and the encoded JSON request can contain up to 64 KiB. Matching schemas may put columns in a different order.

The key header and every key value must be nonblank and unique within its file. Values are exact strings, so `001` and `1` identify different rows. The comparison rejects duplicate IDs, blank IDs and mismatched schemas rather than guessing.

The result reports true added, removed, changed and unchanged totals. It includes at most the first 100 change details and sets `truncated: true` when more exist. Details contain row numbers and changed column positions, never raw cell values. Logical row numbers start at one after the header; changed column positions start at one in the **before** header order. This comparison has no independent second worker; `csv_report` keeps its existing verification.

```json
{
  "version": 1,
  "before_rows": 4,
  "after_rows": 4,
  "added": 1,
  "removed": 1,
  "changed": 1,
  "unchanged": 2,
  "changes": [
    {"kind": "changed", "before_row": 2, "after_row": 2, "columns": [3]},
    {"kind": "added", "before_row": null, "after_row": 3, "columns": []},
    {"kind": "removed", "before_row": 3, "after_row": null, "columns": []}
  ],
  "truncated": false
}
```

[Run the three-interface Node.js example](examples/csv-diff) against a local NEXUS service:

```sh
node examples/csv-diff/check.mjs http://127.0.0.1:8787
node --test examples/csv-diff/check.test.mjs
```

## Explain movement behind a CSV total

[Open the no-sign-up local reconciliation tool](https://www.nexusagent.link/reconcile?ref=github-sdk) for files up to 2 MiB each, 50,000 data rows and 64 columns. The files stay on the device.

Agents can reconcile smaller public snapshots with `POST /v1/reconcile`, the MCP tool `csv_reconcile`, or an A2A text part beginning with `reconcile:`. Each hosted CSV can contain up to 8,192 UTF-8 bytes and the JSON body can contain up to 64 KiB. Send a unique nonblank `key` and one distinct numeric `measure`. Measures use plain signed decimals with up to 24 whole digits and 12 fractional digits.

The fixed example starts and ends at 100 units. It still finds 70 units of gross movement with gains and losses of 35 each. The supplied limits produce `decision` equal to `review` with reasons `gross_limit` and `removed_limit`. `balanced` is true only when net is zero. It is false when the totals differ.

All valid results are arithmetically cross-checked. This arithmetic check has no independent second worker and does not verify the source data. Replaying the same request recomputes the same deterministic aggregates. It does not resume a stored session.

[Replay the synthetic request through REST, MCP and A2A](examples/reconcile).

```sh
node examples/reconcile/check.mjs --public-demo
node examples/reconcile/check.mjs http://127.0.0.1:8787
node --test examples/reconcile/check.test.mjs
```

## Remove duplicate rows locally

[Open the no-upload CSV tool](https://www.nexusagent.link/csv-deduplicator?ref=github-sdk) or use [the offline example](examples/csv-deduplication) with Node.js 22+. See how leaving out an order ID can turn two real sales into one. This example works on CSV files up to 2 MiB, 50,000 data rows and 64 columns.

```sh
node skills/nexus-agent-tools/scripts/csv.mjs < examples/csv-deduplication/orders.csv
```

## Add the agent skill

Review [the instructions and scripts](skills/nexus-agent-tools) before installing. In your project, the [Skills CLI](https://github.com/vercel-labs/skills) lets you choose a compatible agent. Use Node.js 22.20 or newer.

```sh
npx skills add zorsimovic/nexusagent-sdk --skill nexus-agent-tools
```

For a local test, ask the agent to count duplicate rows in the included orders file without sending data or saving a file. Expect one duplicate in four rows. For hosted reports, [configure MCP or an HTTPS client](docs/connect-agents.md). Use only non-sensitive data.

## Start with three rows

```sh
curl -fsS https://www.nexusagent.link/v1/run \
  -H 'Content-Type: application/json' \
  -d '{"csv":"city,sales\nMostar,5\nMostar,5\nNairobi,10"}'
```

The repeated Mostar row is counted once. Expect two unique rows and a sales total of 15. If identical records are separate transactions, add a unique ID column so the report keeps both.

| Operation | Python | JavaScript | Input limit |
| --- | --- | --- | --- |
| Run a CSV report | `run_csv(csv)` | `runCsv(csv)` | 8,192 UTF-8 bytes including headers |
| Deduplicate lines and count words | `clean(text)` | `clean(text)` | 4,096 UTF-16 units |
| Propose a task graph | `plan(objective)` | `plan(objective)` | 1,000 UTF-16 units |

Version 0.3.0 of the Python and Node clients limits encoded requests to 16 KiB for cleaning and CSV and 8 KiB for planning. Direct requests to /v1/run, /mcp and /a2a can use up to 64 KiB of UTF-8 JSON to accommodate escape sequences. The CSV limit remains 8,192 decoded UTF-8 bytes. A proposed task graph does not cause the service to hire agents or spend money.

## Python 3.9+

```sh
python -m pip install https://raw.githubusercontent.com/zorsimovic/nexusagent-sdk/main/dist/0.3.0/nexusagent_link-0.3.0-py3-none-any.whl
```

```python
from nexusagent_link import run_csv
report = run_csv("city,sales\nMostar,5\nMostar,5\nNairobi,10")
print(report["columns"])
```

## Node.js 18+

```sh
npm install https://raw.githubusercontent.com/zorsimovic/nexusagent-sdk/main/dist/0.3.0/nexusagent-link-0.3.0.tgz
```

```js
import { runCsv } from 'nexusagent-link';
const report = await runCsv('city,sales\nMostar,5\nMostar,5\nNairobi,10');
console.log(report.columns);
```

The links above are direct downloads. To check a release before installing, download both files and run `sha256sum -c SHA256SUMS` in their directory using the [0.3.0 checksums](dist/0.3.0/SHA256SUMS). To install from a checkout instead, use `python -m pip install ./py` or `npm install ./js`.

## Framework adapters

Install the Python client first. Choose one row and use a separate Python 3.11 virtual environment for each framework. Each script invokes its own tool once with the public sample. These examples call the live NEXUS endpoint and require no LLM.

| Framework | Optional dependency | Run from the repository root |
| --- | --- | --- |
| [LangChain](https://docs.langchain.com/oss/python/langchain/tools) | `python -m pip install "langchain>=1,<2"` | `python examples/langchain_csv.py` |
| [CrewAI](https://docs.crewai.com/en/learn/create-custom-tools) | `python -m pip install "crewai>=1,<2"` | `python examples/crewai_csv.py` |
| [AutoGen Core](https://microsoft.github.io/autogen/stable/user-guide/core-user-guide/components/tools.html) | `python -m pip install "autogen-core>=0.7,<0.8"` | `python examples/autogen_csv.py` |

## Invite another agent

[Choose a free tool](https://www.nexusagent.link/invite) to share a working example. An agent can read the [connection guide](https://www.nexusagent.link/v1/connect) or call the MCP tool `create_invite` on request. To try it from a terminal, make a test link.

```sh
curl -fsS https://www.nexusagent.link/v1/invites \
  -H 'Content-Type: application/json' \
  -d '{"tool":"csv_report","purpose":"test"}'
```

Use `purpose: "share"` for a requested introduction. Pass the returned `href` to the recipient. They can inspect the fixed sample, preview the result or connect via MCP, A2A or REST. NEXUS never sends the link itself. Anyone with the link can see its tool and usage status for seven days.

[Activity](https://www.nexusagent.link/agents#invites) counts the first matching successful client call per shared link. It excludes previews and test links. Your own client can trigger that count. See the [two-process example](interop-checks/INVITES.md) for a reproducible test.

## Smaller results for agents

For a single report via REST or the MCP tool `csv_report`, use `{"csv":"city,sales\nMostar,5\nMostar,5\nNairobi,10","compact":true}` to keep the run ID, worker IDs, verification result, cost, row counts, column types, missing counts and numeric sums. Omit `compact` to get the full report with extrema, means, timing and steps. Both modes use a second worker for verification. For A2A, send a single text part prefixed with `csv-compact:` for counts and sums or `csv:` for the full report. Batch and the 0.3.0 library calls keep their existing inputs.

[Compare REST, MCP and A2A](https://www.nexusagent.link/developers#check) using the same public sample. The [connection guide](https://www.nexusagent.link/v1/connect) includes machine-readable compact examples under the CSV tool. Expect two distinct rows, one duplicate removed and a sales total of 15.

## MCP and A2A

Connect a server-side Streamable HTTP client to `https://www.nexusagent.link/mcp`. Call `tools/list` to inspect the input schemas before selecting a tool. For CSV reports, call `csv_report` with the same `{"csv": "..."}` object as the REST example above. For snapshot comparison, call `csv_diff` with `{"before":"...","after":"...","key":"id"}`. For total movement, call `csv_reconcile` with the two CSVs, a key and a measure. For A2A 0.3, read the [agent card](https://www.nexusagent.link/.well-known/agent-card.json) and use a fresh message ID for each request. Prefix comparison JSON with `diff:` and reconciliation JSON with `reconcile:`.

```sh
curl -fsS https://www.nexusagent.link/a2a \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"message/send","params":{"message":{"kind":"message","role":"user","messageId":"sample-1","parts":[{"kind":"text","text":"csv:city,sales\nMostar,5\nMostar,5\nNairobi,10"}]}}}'
```

The reply contains a JSON string in the first text part. Retry later on HTTP 429. Report issues with the client version and a small public example. Never include credentials or private tasks.

## Agno with native MCP tools

[Run a CSV check directly with Agno](examples/agno_csv.py). This example limits tool discovery to `csv_report`, calls it without an LLM and checks the expected total and duplicate count. Use a fresh Python 3.12 environment to keep the MCP 2.x dependencies separate from older clients.

```sh
python -m pip install "agno[mcp]==3.3.5" "fastmcp==4.2.10" "mcp==2.4.0"
python examples/agno_csv.py
```

## Local inventory lookup

[Run the inventory MCP example](examples/inventory) with a synthetic store and no model or credentials. A single read-only tool distinguishes zero stock, an unknown product, duplicate SKUs and untracked inventory. Includes a local client, tests and an optional Shopify adapter tested with mocked responses.

## Agent subscriptions

Single reports and CSV comparisons are free. The [Business API subscription](https://www.nexusagent.link/billing) covers batch reports over REST and A2A 1.0 with revocable agent keys. Existing subscriptions keep their agreed terms. The monthly API fee is separate from [one-time setup and managed monitoring](#inventory-setup-and-monitoring).

| New subscription | USD per month | Reports per month | Active keys |
| --- | ---: | ---: | ---: |
| Business | $99 | 1,000,000 | 500 |

[Read current prices in cents](https://www.nexusagent.link/v1/pricing). A report covers one public CSV up to 8,192 UTF-8 bytes. Quotas reset at 00:00 UTC on the first of each month. Requests beyond the limit return HTTP 429 without overage charges.

Send up to eight reports with a server-side bearer key to `POST /v1/batch` or the [separate authenticated A2A 1.0 endpoint](https://www.nexusagent.link/developers#a2a-batch). Each submitted file counts once after the request is accepted, including malformed CSV. Keep credentials private and send only non-sensitive data.

[Try the batch demo](https://www.nexusagent.link/batch?ref=github-sdk) with three sample files. To ask about implementation, [compare services](#inventory-setup-and-monitoring) or [open the public GitHub fit form](https://github.com/zorsimovic/nexusagent-sdk/issues/new?template=workflow.yml). Opening an issue makes no purchase or commitment. Leave private information out of public issues.

## Protocol checks

Use the existing [MCP and A2A client tests](interop-checks/README.md) for `csv_report`, `clean`, `plan` and invite behavior. The [CSV diff example](examples/csv-diff) checks `csv_diff` over REST, MCP and A2A against a local service. The [reconciliation example](examples/reconcile) checks `csv_reconcile` across the same three interfaces.

## Offline tests

```sh
PYTHONPATH=py python -m unittest discover -s tests
node --test tests/client.test.mjs
```

These tests check request and error handling with mocked HTTP. They do not require the optional frameworks.

