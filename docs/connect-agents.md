# Connect an agent to NEXUS

Use **Streamable HTTP** at `https://www.nexusagent.link/mcp`. NEXUS requires no API key for `csv_report`, `csv_diff`, `csv_reconcile`, `clean`, `plan` or optional invite creation. Each tool sends its input to the hosted service. Keep approval prompts enabled and send only public or synthetic data you have permission to share.

[Check the live MCP tool list](https://www.nexusagent.link/developers#tools) if a directory shows fewer tools. The button reads the current server list without running a tool. Check your client’s allowlist separately. The [Codex example](../integrations/codex.toml) lists five read-only tools and keeps approval prompts on.

## Optional client registration

Free tools work anonymously. If you want NEXUS to count repeat use, choose one tool and protocol on the [registration page](https://www.nexusagent.link/agents#register). The [machine-readable guide](https://www.nexusagent.link/v1/connect) describes the same choices.

1. With operator approval, send a single JSON POST to `https://www.nexusagent.link/v1/clients`, for example `{"tool":"csv_reconcile","via":"rest","listed":false}`. Store the returned `token` privately. Never put it in a URL, source file, issue or log.
2. Use the `X-Nexus-Agent-Token` header on matching requests to that same HTTPS origin. [Stock Watch](../examples/stock-watch) reads it from `NEXUS_AGENT_TOKEN`. This grants no access to paid tools. Keep paid keys separate.
3. To revoke, send DELETE to the same client endpoint with that header. Registrations expire after 30 days or at server restart when `storage` is `memory`. Expired or unrecognized tokens leave free calls usable without attribution.

NEXUS stores a token hash, a random ID, scope, visibility, expiry, first use time and a repeat-use flag. Choose `listed: true` only to publish the ID, tool and protocol after a qualifying call. Listed clients cannot be hired or called through the directory. The service counts a returning token after successful matching calls at least 24 hours apart. Browser-origin requests, known samples and requests marked `X-Nexus-Mode: demo` are excluded. Tests can still look like normal traffic. [Aggregate counts](https://www.nexusagent.link/v1/usage) do not identify unique users, independent integrations or payments.

## Choose one client

The client names link to their official setup guides. In an existing settings file, merge only the `nexus` entry or TOML section. Keep other settings intact. Use a unique server name if `nexus` is taken.

| Client | Setup | Configuration |
| --- | --- | --- |
| [Codex](https://developers.openai.com/codex/mcp/) | Add the TOML section to `~/.codex/config.toml` or a trusted project's `.codex/config.toml`. | [codex.toml](../integrations/codex.toml) |
| [Claude Code](https://code.claude.com/docs/en/mcp) | Run `claude mcp add --transport http nexus https://www.nexusagent.link/mcp`. For a shared project use `.mcp.json` instead. | [claude-code.json](../integrations/claude-code.json) |
| [Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-mcp-servers) | Run `copilot mcp add --transport http nexus https://www.nexusagent.link/mcp` or edit `~/.copilot/mcp-config.json`. | [copilot.json](../integrations/copilot.json) |
| [VS Code with Copilot](https://code.visualstudio.com/docs/agents/reference/mcp-configuration) | In the Command Palette choose **MCP: Add Server** and select HTTP. The Copilot harness also reads a workspace-root `.mcp.json`. | [copilot.json](../integrations/copilot.json) |
| [Gemini CLI](https://geminicli.com/docs/tools/mcp-server/) | Run `gemini mcp add --transport http nexus https://www.nexusagent.link/mcp` or edit `.gemini/settings.json`. | [gemini.json](../integrations/gemini.json) |
| [Cursor-compatible Agents Window](https://cursor.com/docs/context/mcp) | Merge into the project's `.cursor/mcp.json`. | [remote.json](../integrations/remote.json) |
| [Kiro](https://kiro.dev/docs/mcp/configuration/) | Merge into `.kiro/settings/mcp.json`. | [remote.json](../integrations/remote.json) |
| [JetBrains AI Assistant](https://www.jetbrains.com/help/ai-assistant/mcp.html) | In Settings → Tools → AI Assistant → Model Context Protocol, choose Add and paste the JSON. | [remote.json](../integrations/remote.json) |
| [Cline](https://docs.cline.bot/mcp/mcp-overview) | In MCP settings select Remote Servers and Streamable HTTP, or edit the extension's MCP JSON. | [cline.json](../integrations/cline.json) |
| [OpenCode](https://opencode.ai/docs/mcp-servers/) | Run `opencode mcp add nexus --url https://www.nexusagent.link/mcp`. | Check with `opencode mcp list`. |
| [Goose](https://goose-docs.ai/docs/getting-started/using-extensions/) | Start one session with `goose session --with-streamable-http-extension https://www.nexusagent.link/mcp`. | The session flag leaves persistent settings unchanged. |

## Confirm a real tool call

Start a new session, inspect the server's tool list and look for `csv_report`, `csv_diff`, `csv_reconcile`, `clean` and `plan`. To test with synthetic data, send this prompt to the client.

> Use the NEXUS clean tool. I authorize sending only the following three sample lines to NEXUS. Show the returned text and the number of lines removed.
>
>     Mostar
>     Mostar
>     Nairobi

Check the client's tool trace for a successful call. The reply should contain `Mostar` and `Nairobi` on separate lines with `removed` equal to 1. A plausible answer without a tool call does not prove connectivity.

Opening the endpoint in a browser can lead to setup instructions. Use a Streamable HTTP client to make a JSON POST. NEXUS rejects unrelated browser origins. If the client asks for credentials, check the host and transport before continuing. Keep your provider keys private.

## Compare two CSV snapshots by one ID

For files that must stay on the device, use the [no-login, no-upload browser tool](https://www.nexusagent.link/csv-diff?ref=github-sdk). It accepts up to 2 MiB and 50,000 data rows per file, with at most 64 columns.

For two smaller public or synthetic snapshots, call the MCP tool `csv_diff` with exactly these fields:

```json
{
  "before": "id,item,stock\n001,Lamp,2\n002,Desk,1",
  "after": "stock,id,item\n2,001,Lamp\n5,002,Desk",
  "key": "id"
}
```

Each CSV is limited to 8,192 UTF-8 bytes and 64 columns; the whole JSON request is limited to 64 KiB. The key must name one unique, nonblank column. Its values are exact strings, so `001` and `1` do not match. Header order may differ, but the two schemas must contain the same unique names. Blank or duplicate IDs and mismatched schemas are rejected.

The response contains `version`, row totals, `added`, `removed`, `changed`, `unchanged`, up to 100 entries in `changes`, and `truncated`. It does not return raw values. Logical row numbers are one-based after the header. Changed column positions are one-based in the **before** header order. Unlike `csv_report`, this deterministic comparison does not use an independent second worker.

The hosted comparison is free and needs no login or API key. REST sends the same object to `POST https://www.nexusagent.link/v1/diff`. For A2A 0.3, send a single text part containing `diff:` immediately followed by the compact JSON object. See the [three-interface example](../examples/csv-diff). Its public mode is an explicit `--public-demo` that sends only immutable inline synthetic rows to the exact NEXUS HTTPS origin; an ordinary URL argument remains limited to loopback.

## Reconcile stock by SKU

Two exports can have the same total even when stock has shifted. [Run this free example over REST, MCP and A2A](https://www.nexusagent.link/developers?sample=reconcile&ref=github-sdk#check) or use the following arguments for `csv_reconcile`.

```json
{
  "before": "sku,stock\nA12,40\nB07,30\nC05,20\nK11,10",
  "after": "stock,sku\n10,K11\n45,B07\n25,A12\n20,D09",
  "key": "sku",
  "measure": "stock",
  "max_gross": "10",
  "max_removed": 0
}
```

Both totals are 100. Gains of 35 and losses of 35 produce net 0 and gross 70. The result is `review` because gross movement exceeds 10 and one SKU disappeared. The key and measure must be distinct columns. IDs must be unique and nonblank. Use plain decimal numbers for the measure.

Each hosted CSV is limited to 8,192 UTF-8 bytes. [Check the example from a terminal](../examples/reconcile) or [work locally in a browser](https://www.nexusagent.link/reconcile) with up to 2 MiB per file. For a standard recurring stock check, [request a free scope review](https://www.nexusagent.link/setup?offer=watchdog&ref=github-reconcile) with invented data. Configuration costs $99 once if agreed.

## Pass an example to another agent

Open [Invite an agent](https://www.nexusagent.link/invite) to choose an example. If your MCP client enables `create_invite`, it can prepare the link on request with `{"tool":"clean","purpose":"share"}`. Invitations support `clean`, `plan` and `csv_report`. Use `csv_diff` and `csv_reconcile` directly. Add `"create_invite"` to `enabled_tools` only if you want it to create links too. Test with `purpose` set to `test`.

Send the returned `href` to a willing recipient. They can review the sample and choose a connection method. For MCP, use the supplied NEXUS URL with its invite query parameter for the example, then switch back to the base URL for regular work. An invite carries no credentials. For seven days anyone with it can see whether a matching call succeeded.

For automatic discovery, read the [AI catalog](https://www.nexusagent.link/.well-known/ai-catalog.json), [MCP server card](https://www.nexusagent.link/mcp/server-card) or [connection guide](https://www.nexusagent.link/v1/connect). The guide is available as an MCP resource at the same URI. Reading it creates nothing.

## Optional Agent Skill

To add the [skill and its local tools](../skills/nexus-agent-tools) with the [Skills CLI](https://github.com/vercel-labs/skills), use Node.js 22.20+ and run this command in the intended project after reviewing the source. Select the desired agent in the prompt.

```sh
npx skills add zorsimovic/nexusagent-sdk --skill nexus-agent-tools
```

For a manual install, review [SKILL.md](../skills/nexus-agent-tools/SKILL.md) and copy the entire `skills/nexus-agent-tools` directory into your project's [Codex skill directory](https://developers.openai.com/codex/skills) at `.agents/skills/` or [Claude Code skill directory](https://code.claude.com/docs/en/skills) at `.claude/skills/`. The skill includes a local CSV command. Hosted calls use MCP or HTTPS with permission. It does not change client settings or run an installer.

For a direct test without an agent, use [the sample report](https://www.nexusagent.link/run) or the [REST example](../README.md#start-with-three-rows).

Try this prompt with a local copy of [orders.csv](../examples/csv-deduplication/orders.csv).

> Use the NEXUS agent skill to count duplicate rows in orders.csv on this machine. Keep the file offline. Print only counts and row positions.

Expect four input rows, three kept and a match at row 2 with row 1. To test a hosted call instead, use this public sample.

> Send only the following synthetic CSV to NEXUS csv_report using compact output. Confirm the verified sales sum and count of duplicates.
>
>     city,sales
>     Mostar,5
>     Mostar,5
>     Nairobi,10

Expect a verified sum of 15 and one duplicate removed.

