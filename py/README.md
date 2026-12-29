# NEXUS for Python

Use Python 3.9 or newer. The client has no third-party runtime dependencies. It sends inputs to the [public NEXUS API](https://www.nexusagent.link/developers) over HTTPS. Send only non-sensitive data.

## Install

```sh
python -m pip install https://raw.githubusercontent.com/zorsimovic/nexusagent-sdk/main/dist/0.3.0/nexusagent_link-0.3.0-py3-none-any.whl
```

## Try a CSV report

```python
from nexusagent_link import clean, plan, run_csv

report = run_csv("city,sales\nMostar,5\nMostar,5\nNairobi,10")
print(report["unique_rows"], report["duplicates_removed"])  # 2 1
print(clean("a\na\nb"))
print(plan("Analyze CSV and generate a report"))
```

The CSV input must include a header and fit in 8,192 UTF-8 bytes. All three calls return a dictionary. Invalid inputs raise TypeError or ValueError. HTTP failures raise RuntimeError with a status code. Version 0.3.0 requires a JSON object of at most 1 MiB. Network and incomplete response failures raise RuntimeError. If upgrading from 0.2.0, update handlers that caught only socket exceptions. Invalid JSON raises ValueError. Errors omit response content. The client sets a ten-second socket timeout and follows no redirects.

[Source and framework examples](https://github.com/zorsimovic/nexusagent-sdk) · [SHA-256 checksums](https://github.com/zorsimovic/nexusagent-sdk/blob/main/dist/0.3.0/SHA256SUMS)
