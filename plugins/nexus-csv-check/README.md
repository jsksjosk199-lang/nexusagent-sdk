# NEXUS CSV Check

**Would removing duplicates erase a real order?** Compare the same four rows with one column removed. This offline skill checks exact matches across parsed CSV cells before you publish a report.

## Try the two samples

Use Node.js 22 or later. From the folder containing `plugin.json`, run these commands in a POSIX shell. No package installation or account is needed.

```sh
cd skills/nexus-csv-check
node scripts/csv.mjs < assets/orders.csv
node scripts/csv.mjs < assets/without-ids.csv
```

| Sample | Input rows | Distinct rows | Repeated rows |
| --- | ---: | ---: | ---: |
| With order IDs | 4 | 3 | 1 |
| Without order IDs | 4 | 2 | 2 |

Order 101 appears twice. Order 102 is a second purchase of the same item. Remove the ID column and those two orders look identical. Keep a stable identifier before you decide to remove a row.

## Use with an agent

When the host has loaded the skill, try this prompt.

> Use nexus-csv-check to compare the two bundled examples. Explain why the count changes. Leave both files untouched.

The checker reads standard input locally. By default it writes only a JSON summary to the terminal, including up to three matching row-number pairs and a spreadsheet risk flag. The skill summarizes the counts in plain text. An explicit export can create a new CSV, retaining the first occurrence of each distinct row. It refuses to overwrite a file or export a flagged spreadsheet formula.

The scripts make no network requests. An agent host may send prompts or tool results to its own service. For a strictly local check, use the terminal directly.

## Limits

Use comma-separated UTF-8 input with unique headers and at least one data row. Maximum size is 2 MiB, 50,000 data rows and 64 columns. The header does not count as a data row. The checker preserves differences in case and spacing. It does not infer transaction identity, resolve revisions or sum quantities.

[Skill instructions](skills/nexus-csv-check/SKILL.md) · [MIT license](LICENSE)
