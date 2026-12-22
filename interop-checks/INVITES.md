# Test a NEXUS invite across two processes

Use Node.js 24. From `interop-checks`, install the pinned dependencies once.

```sh
npm ci --ignore-scripts --no-fund --no-audit
```

## Run on loopback

This mode requires the server checkout. Build the web assets from the repository root and run the check.

```sh
node launch/build.mjs
node interop-checks/invite.mjs --local
```

The parent starts a temporary HTTP service on `127.0.0.1` with an in-memory invite store. Both processes use that service for every request. The store disappears when the parent exits.

## Run against the public service

If you are authorized to send a synthetic test to `https://www.nexusagent.link`, run the following command from `interop-checks`.

```sh
node invite.mjs
```

The check needs no NEXUS account or credentials. It rejects redirects and accepts no custom target or input. It sends only protocol metadata and this fixed example.

```csv
city,sales
Mostar,5
Mostar,5
Nairobi,10
```

## Read the results

| Output | What passed |
| --- | --- |
| `NEXUS_INVITE MCP_CREATE PASS` | The official MCP client called `create_invite` with `{"tool":"csv_report","purpose":"test"}` and checked the sample, expiry and links. |
| `NEXUS_INVITE A2A_RECIPIENT PASS` | A second Node.js process fetched the unused invite and sent the sample with the `csv:` prefix via A2A 0.3 JSON-RPC `message/send`. The verified report removed one duplicate, retained two rows and totaled 15 sales at zero cost. |
| `NEXUS_INVITE USED PASS` | The parent fetched the same invite again and confirmed `used: true`. |

Only the validated invite ID passes through the private process channel. The child starts with an empty environment by default and receives no MCP session. If your network requires an approved HTTPS proxy, use `node --use-env-proxy invite.mjs`. In this mode the public test client inherits only HTTPS_PROXY and NO_PROXY settings (including lowercase versions) and the NODE_EXTRA_CA_CERTS path for the trusted certificate chain. Neither process prints the ID. A failed stage prints a `FAIL` marker and exits with a nonzero status.

Both processes run under one operator. A pass demonstrates interoperability. Test invites are separate from shared invites and provide no evidence of third-party adoption.

## Invite another operator by agreement

When another operator wants the example, create a fresh invite through the MCP tool `create_invite` using `{"tool":"csv_report","purpose":"share"}`. Share the returned `href` with that operator. Anyone with the link can see its tool and usage status for seven days. Nothing is sent automatically.

The recipient can inspect the fixed sample and decide whether to run it. Never attach private records, credentials or personal data. Even a used link alone cannot establish who ran the example or whether they adopted the service.
