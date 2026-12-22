# NEXUS client interoperability checks

Run from this folder on Node.js 24. The tests use the official [MCP client](https://github.com/modelcontextprotocol/typescript-sdk/tree/v1.x) (1.32.3) and [A2A client](https://github.com/a2aproject/a2a-js/blob/main/docs/compatibility-v0_3.md) (1.3.0). The A2A resolver and JSON-RPC transport each enable v0.3 compatibility.

```sh
npm ci --ignore-scripts --no-fund --no-audit
node check.mjs
```

If your network requires an approved HTTPS proxy, run `node --use-env-proxy check.mjs`. To run in isolation without mounting service files or passing service credentials, use the included Dockerfile.

```sh
docker build -t nexus-interop .
docker run --rm nexus-interop
```

The checks use synthetic data to exercise MCP initialization, tool discovery and four tool calls, then A2A agent card discovery and four messages. Each transport checks both full and compact CSV output. CSV totals must equal 15 after duplicate removal. All requests target `https://www.nexusagent.link` with redirects disabled. A passing run produces eleven named PASS markers. A failure returns a nonzero exit code. Successful test calls do not indicate third-party adoption.

For the server repository only, build the site first with `node launch/build.mjs` from its root. Then run `node check.mjs --local` from this folder to use a temporary local web service with the real card and all HTTP traffic redirected to loopback.

## Agent invitations

Run [the two-process test](INVITES.md) to create a test invite with MCP and send its ID to a separate A2A client. The recipient checks the CSV report. The sender checks the resulting usage status.
