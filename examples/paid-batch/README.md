# Check a batch before a recurring report

This Node.js 22+ example runs once and prints one JSON record. A reporting job can use it to check several public CSVs in a single request, inspect duplicate counts and missing values, and stop publication if any report failed. It installs nothing and creates no subscription or schedule.

## Try it offline

From the SDK repository root, run these commands. No account, agent key, network or report quota is needed.

```sh
node examples/paid-batch/check.mjs
node --test examples/paid-batch/check.test.mjs
```

The first command validates two built-in samples with four and two data rows. Look for `mode: "offline"`, `quota_used: 0` and `reports_if_sent: 2`. Offline mode only preflights the CSVs. The tests use fake responses. Neither confirms live billing or client compatibility.

To inspect a file without sending it, pass its path. For example, these two operations create and preflight a synthetic weekly report.

```sh
(set -C; printf 'line_id,units,region\nA01,2,West\nA02,5,\nA01,2,West\nA03,2,West\n' > weekly.csv) &&
  node examples/paid-batch/check.mjs weekly.csv
```

## Use an existing subscription

Only send public or synthetic CSVs you have permission to share. The example rejects NEXUS-shaped credentials but cannot identify every secret or personal detail. Review each data source before enabling uploads.

1. Have an authorized operator provision a revocable agent key in [billing](https://www.nexusagent.link/billing). Inject it as `NEXUS_API_KEY` via the server or CI secret store. Keep it out of command lines, logs and client-side code.
2. After approval, add the command below to the existing reporting job. Each invocation with `--send-public` attempts **one quota-consuming request** to `https://www.nexusagent.link/v1/batch`. This version does not retry, follow redirects or remember which files have run.
3. Check the exit code and JSON before publishing. Prevent overlapping jobs and disable automatic retries on this step.

```sh
node examples/paid-batch/check.mjs --send-public weekly.csv
```

For the sample above, expect four input rows, three distinct rows, one duplicate removed, a sum of **9** in `results[0].columns[1].sum` and one missing region in `results[0].columns[2].missing`. The repeated A01 is assumed to be a resend. Change just the second A01 to A04 and the expected sum is **11**, with four distinct rows. These checks cannot establish what a source record means.

Pass up to eight file paths after the flag. Reports are independent. The server removes identical rows within each CSV. It returns results in file order and columns in header order. The CLI prints counts and sums without filenames, header text, raw rows or credentials. File and column indexes start at zero.

The included [preflight module](https://www.nexusagent.link/batch-preflight.mjs) mirrors the NEXUS batch page. Use ordinary UTF-8 CSV files with a header and at least one row, at most 64 columns, 8,192 bytes per CSV, and 64 KiB total encoded JSON. Preflight catches common mistakes before submission. Each accepted file uses one monthly report, including any that later fail.

| Exit | What the operator should do |
| --- | --- |
| 0 | In offline mode, inspect the file counts. In paid mode, all results were verified. Check `remaining` and your reporting thresholds. |
| 2 | Correct the files, arguments, TLS settings or rejected request. |
| 3 | Check agent key validity or subscription access. |
| 4 | Quota exhausted or insufficient for this batch. Check the allowance in billing. |
| 5 | Outcome unconfirmed, including timeouts after 60 seconds, network failures or malformed receipts. Check billing before considering another run. |
| 6 | One or more reports failed in an accepted batch. Inspect `results` by index and `quota_used`. Keep successes and investigate failed entries before resending any file. |
