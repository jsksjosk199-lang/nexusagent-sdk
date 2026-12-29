const maxBytes = 2 * 1024 * 1024;
const headerError = 'Use unique, single-line column names of 1–128 characters.';

// Inspect parsed values, including the original header cells. Never execute or
// rewrite a value. A tab or line break at the start also merits a warning.
const formulaPrefix = /^[\s\p{Cc}\p{Cf}]*[=+@\-＝＋＠－]/u;
const leadingControl = /^[\p{Zs}]*[\p{Cc}\p{Cf}]/u;
const negativeNumber = /^-(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/;
function spreadsheetRisk(cell) {
  return leadingControl.test(cell) ||
    (formulaPrefix.test(cell) && !negativeNumber.test(cell.trim()));
}

function headerLabel(cell) {
  const label = cell.trim();
  // Bound normalization work even for a huge string of combining marks.
  if (label.length > 1024) throw new Error(headerError);
  const name = label.normalize('NFC');
  if (!name || name.length > 128 || /[\r\n\t]/.test(name)) throw new Error(headerError);
  return name;
}

// Offline equivalent of the CSV parsing and exact row identity rules in
// workflow.mjs. Keep only one parsed record at a time and copy source slices
// for export so that the first spelling of every retained field is preserved.
// Optional synchronous visitor receives each first occurrence and its 1-based
// data record number. Do not release results until the entire CSV has passed.
export function dedupe(csv, options = {}) {
  if (typeof csv !== 'string') throw new Error('Provide CSV text or a UTF-8 CSV file.');
  if (csv.length > maxBytes || new TextEncoder().encode(csv).length > maxBytes)
    throw new Error('Use a CSV file of at most 2 MiB in UTF-8.');
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\uD800-\uDFFF]/u.test(csv))
    throw new Error('The CSV contains invalid characters. Check the UTF-8 encoding.');

  let i = csv.startsWith('\uFEFF') ? 1 : 0;
  const kept = [csv.slice(0, i)];
  const seen = new Map();
  const examples = [];
  let headers, inputRows = 0, risky = false, separator = '';
  const atBreak = () => csv[i] === '\r' || csv[i] === '\n';
  while (i < csv.length) {
    if (atBreak()) { i++; continue; }
    if (inputRows === 50000) throw new Error('Use at most 50,000 data rows.');
    const start = i;
    const row = [];
    while (true) {
      if (row.length === 64) throw new Error('Use at most 64 columns.');
      let cell;
      if (csv[i] === '"') {
        const from = ++i;
        let end = csv.indexOf('"', i);
        while (end !== -1 && csv[end + 1] === '"') end = csv.indexOf('"', end + 2);
        if (end === -1) throw new Error('A quoted field is missing its closing quote.');
        cell = csv.slice(from, end).replace(/""/g, '"');
        i = end + 1;
        if (i < csv.length && csv[i] !== ',' && !atBreak())
          throw new Error('Only a comma or line break can follow a closing quote.');
      } else {
        const from = i;
        while (i < csv.length && csv[i] !== ',' && !atBreak()) {
          if (csv[i] === '"') throw new Error('A quote was found inside an unquoted field.');
          i++;
        }
        cell = csv.slice(from, i);
      }
      row.push(cell);
      if (csv[i] !== ',') break;
      i++;
    }

    if (!headers) {
      headers = row.map(headerLabel);
      if (new Set(headers.map(name => name.toLowerCase())).size !== headers.length)
        throw new Error(headerError);
    } else {
      if (row.length !== headers.length)
        throw new Error('Each data row must have the same number of columns as the header.');
      inputRows++;
      const key = JSON.stringify(row);
      const first = seen.get(key);
      if (first !== undefined) {
        if (examples.length < 3) examples.push({first, repeat: inputRows});
        continue;
      }
      seen.set(key, inputRows);
      options?.onUniqueRow?.(row.slice(), inputRows, headers.slice());
    }
    risky ||= row.some(spreadsheetRisk);
    kept.push(separator, csv.slice(start, i));
    separator = csv.startsWith('\r\n', i) ? '\r\n' : csv[i];
  }
  if (!inputRows) throw new Error('Include a header and at least one data row.');
  if (csv.endsWith('\n') || csv.endsWith('\r')) kept.push(separator);
  return {inputRows, uniqueRows: seen.size, removed: inputRows - seen.size,
    headers, examples, output: kept.join(''), risky};
}
