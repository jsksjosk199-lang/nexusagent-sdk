# NEXUS for Node.js

Use Node 18 or newer with ES modules. This client has no third-party runtime dependencies. It sends inputs to the [public NEXUS API](https://www.nexusagent.link/developers) over HTTPS. Send only non-sensitive data.

## Install

```sh
npm install https://raw.githubusercontent.com/zorsimovic/nexusagent-sdk/main/dist/0.3.0/nexusagent-link-0.3.0.tgz
```

## Try a CSV report

Save as `report.mjs` and run `node report.mjs`.

```js
import { clean, plan, runCsv } from 'nexusagent-link';

const report = await runCsv('city,sales\nMostar,5\nMostar,5\nNairobi,10');
console.log(report.unique_rows, report.duplicates_removed); // 2 1
console.log(await clean('a\na\nb'));
console.log(await plan('Analyze CSV and generate a report'));
```

The CSV input must include a header and fit in 8,192 UTF-8 bytes. All three calls return a Promise for a JSON object. Version 0.3.0 caps responses at 1 MiB and requires a UTF-8 JSON object. The client rejects invalid inputs and HTTP errors, stops on redirects and aborts after ten seconds.

[Source and framework examples](https://github.com/zorsimovic/nexusagent-sdk) · [SHA-256 checksums](https://github.com/zorsimovic/nexusagent-sdk/blob/main/dist/0.3.0/SHA256SUMS)
