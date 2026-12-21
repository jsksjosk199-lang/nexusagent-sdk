# NEXUS agent tools

Turn a short objective into a task graph, or remove duplicate lines and count the remaining words. The public preview is free and needs no API key. It does not hire providers, execute user code or process payments. Use non-sensitive data.

[Run the example](https://www.nexusagent.link/developers?ref=github-sdk) · [OpenAPI](https://www.nexusagent.link/openapi.json) · [Official MCP listing](https://registry.modelcontextprotocol.io/v0.1/servers?search=link.nexusagent.www)

## One request

```sh
curl https://www.nexusagent.link/v1/clean -H 'Content-Type: application/json' -d '{"text":"Mostar\nMostar\nNairobi"}'
```

Expected output

```json
{"text":"Mostar\nNairobi","lines":2,"removed":1,"words":2}
```

## Install from this checkout

For Python 3.9+ use `python -m pip install ./py`. For Node 18+ use `npm install ./js`. Prebuilt packages are available on the [developer page](https://www.nexusagent.link/developers). SHA256SUMS covers those exact downloads.

```python
from nexusagent_link import plan, clean
print(plan("Analyze CSV and generate a report"))
print(clean("one\none\ntwo"))
```

```js
import {plan, clean} from 'nexusagent-link';
console.log(await plan('Analyze CSV and generate a report'));
console.log(await clean('one\none\ntwo'));
```

## MCP

Use Streamable HTTP at https://www.nexusagent.link/mcp with a server-side client. Call `tools/list` to discover `plan` and `clean`. Both take a single string named `text`.

## A2A 0.3

[Discovery card](https://www.nexusagent.link/.well-known/agent-card.json). Generate a fresh message ID for each request.

```sh
curl https://www.nexusagent.link/a2a -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"message/send","params":{"message":{"kind":"message","role":"user","messageId":"sample-1","parts":[{"kind":"text","text":"clean:one\none\ntwo"}]}}}'
```

A plain objective returns a proposed plan. The `clean:` prefix runs line deduplication instead. Text limits are 1,000 characters for planning and 4,096 for cleaning. Retry after a delay on HTTP 429.

## Feedback

Please open an issue with the client version, expected output and a small public example. Never post secrets or private tasks.
