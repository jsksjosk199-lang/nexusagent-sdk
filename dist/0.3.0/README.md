# NEXUS clients 0.3.0

This update adds a 1 MiB response limit, strict UTF-8 decoding and checks for a finite JSON object. Invalid or interrupted results stop processing. Both libraries keep the same three public functions and request limits.

## Install locally

Start in this directory in a checkout, or download [the wheel](nexusagent_link-0.3.0-py3-none-any.whl), [the Node package](nexusagent-link-0.3.0.tgz) and [the checksums](SHA256SUMS) together. Verify both files and run the install command for your language.

```sh
sha256sum -c SHA256SUMS
python -m pip install ./nexusagent_link-0.3.0-py3-none-any.whl
npm install ./nexusagent-link-0.3.0.tgz
```

If upgrading from version 0.2.0, handle Python RuntimeError for transport or HTTP failures and ValueError for invalid JSON. Avoid branching on low-level socket messages. The clients never retry a failed call. They still send data to the public service when called. Keep private inputs local.

## Try the SDK examples offline

From the repository root, use Node 24 to run the local A2A replay and verify the three named Stock Watch cases. No account or service is needed.

```sh
node examples/a2a-v1/offline.mjs
node examples/stock-watch/verify-pilot.mjs
```

The first command checks two decisions with unchanged totals. A missing product and gross movement of 70 trigger review. Reordering alone passes. The second command verifies all three required cases, including the looser threshold control. A passing pilot checks the examples only.

The [A2A guide](../../examples/a2a-v1) explains the new connection milestones. Download the [interactive guide](../../docs/connection-guide.html) to read the labels offline. The [observation exercise](../../examples/csv-deduplication#separate-record-counts-from-observation-evidence) separates deduplication from a claim that different operators made independent observations.

Version 0.2.0 remains available via the existing hosted downloads with its [original checksums](../../SHA256SUMS). The SDK repository distributes these 0.3.0 builds directly.
