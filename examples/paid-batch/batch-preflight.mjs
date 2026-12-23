/* global TextEncoder */
const csvLimit = 8192;
const bodyLimit = 64 * 1024;
const reportLimit = 8;
const encoder = new TextEncoder();

const messages = {
  report_count: 'Choose 1–8 CSV files at a time.',
  report_shape: 'The selected item is not a CSV report.',
  empty_csv: 'The CSV must contain non-whitespace text.',
  invalid_unicode: 'The CSV is not valid well-formed UTF-8 text.',
  csv_size: 'The CSV exceeds 8,192 UTF-8 bytes.',
  invalid_characters: 'The CSV contains unsupported control characters.',
  too_many_columns: 'The CSV has more than 64 columns.',
  unclosed_quote: 'The CSV has an unclosed quoted field.',
  quoted_field_tail: 'A quoted field is followed by an unexpected character.',
  quote_in_plain_field: 'An unquoted field contains a quote.',
  invalid_headers: 'Headers must be unique single-line labels of 1–128 characters.',
  row_width: 'A data row has a different number of columns than the header.',
  no_data_rows: 'The CSV needs a header and at least one data row.',
  numeric_precision: 'Numeric values or totals exceed the supported safe range or 12-decimal precision.',
  body_size: 'The encoded request exceeds 64 KiB. Select fewer files or remove rows.',
  check_unavailable: 'Local preflight could not complete for this file.',
};

class Invalid extends Error {
  constructor(code) {
    super(messages[code]);
    this.code = code;
  }
}

function invalid(code) {
  throw new Invalid(code);
}

function isWellFormed(text) {
  if (typeof text.isWellFormed === 'function') return text.isWellFormed();
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      if (++i >= text.length) return false;
      const next = text.charCodeAt(i);
      if (next < 0xdc00 || next > 0xdfff) return false;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) return false;
  }
  return true;
}

function byteSize(text) {
  return encoder.encode(text).length;
}

// Keep this parser aligned with workflow.mjs. It returns counts only; selected
// field values never leave this module or enter the page.
function parse(csv) {
  if (csv.length > csvLimit || byteSize(csv) > csvLimit) invalid('csv_size');
  if (!isWellFormed(csv)) invalid('invalid_unicode');
  // eslint-disable-next-line no-control-regex -- reject controls other than tab, CR and LF
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(csv))
    invalid('invalid_characters');
  let i = csv.startsWith('\uFEFF') ? 1 : 0;
  let headers;
  const rows = [];
  const atBreak = () => csv[i] === '\n' || csv[i] === '\r';
  while (i < csv.length) {
    if (atBreak()) { i++; continue; }
    const row = [];
    while (true) {
      if (row.length === 64) invalid('too_many_columns');
      let cell = '';
      if (csv[i] === '"') {
        i++;
        while (true) {
          const end = csv.indexOf('"', i);
          if (end === -1) invalid('unclosed_quote');
          cell += csv.slice(i, end);
          i = end + 1;
          if (csv[i] !== '"') break;
          cell += '"';
          i++;
        }
        if (i < csv.length && csv[i] !== ',' && !atBreak()) invalid('quoted_field_tail');
      } else {
        const start = i;
        while (i < csv.length && csv[i] !== ',' && !atBreak()) {
          if (csv[i] === '"') invalid('quote_in_plain_field');
          i++;
        }
        cell = csv.slice(start, i);
      }
      row.push(cell);
      if (csv[i] !== ',') break;
      i++;
    }
    if (!headers) {
      headers = row.map(name => name.trim().normalize('NFC'));
      if (headers.some(name => !name || name.length > 128 || /[\r\n\t]/.test(name)) ||
          new Set(headers.map(name => name.toLowerCase())).size !== row.length)
        invalid('invalid_headers');
    } else {
      if (row.length !== headers.length) invalid('row_width');
      rows.push(row);
    }
  }
  if (!rows.length) invalid('no_data_rows');
  return {headers, rows};
}

const scale = 1_000_000_000_000n;
const numericLimit = BigInt(Number.MAX_SAFE_INTEGER) * scale;
const decimal = /^([+-]?)(\d+(?:\.\d*)?|\.\d+)(?:[eE]([+-]?\d+))?$/;
const identifier = /(?:^|[\s_-])(?:id|uuid|phone|mobile|postcode|zip|ssn|iban|account|code)(?:$|[\s_-])/i;

function units(text) {
  const [, sign, mantissa, exponent = '0'] = decimal.exec(text);
  const [whole, fraction = ''] = mantissa.split('.');
  const digits = (whole + fraction).replace(/^0+/, '');
  if (!digits) return 0n;
  const power = Number(exponent) + 12 - fraction.length;
  if (digits.length + power > 28 || digits.length + power < 1) invalid('numeric_precision');
  if (power < 0 && /[1-9]/.test(digits.slice(power))) invalid('numeric_precision');
  const value = BigInt(power < 0 ? digits.slice(0, power) : digits + '0'.repeat(power));
  if (value > numericLimit) invalid('numeric_precision');
  return sign === '-' ? -value : value;
}

function asNumber(value) {
  const number = Number(value + 'e-12');
  if (units(String(number)) !== value) invalid('numeric_precision');
  return number;
}

function numeric(name, values) {
  return values.length > 0 && !identifier.test(name) &&
    values.every(value => decimal.test(value) && !/^[+-]?0\d/.test(value));
}

function validateNumbers(headers, rows) {
  const unique = Array.from(new Map(rows.map(row => [JSON.stringify(row), row])).values());
  for (const [index, name] of headers.entries()) {
    const cells = unique.map(row => row[index].trim()).filter(Boolean);
    if (!numeric(name, cells)) continue;
    let total = 0n;
    for (const cell of cells) {
      const value = units(cell);
      asNumber(value);
      total += value;
    }
    asNumber(total);
  }
}

export function preflightBatch(reports) {
  if (!Array.isArray(reports) || reports.length < 1 || reports.length > reportLimit)
    return {ok:false, index:null, code:'report_count', error:messages.report_count};
  const files = [];
  for (const [index, report] of reports.entries()) {
    try {
      if (!report || typeof report !== 'object' || Array.isArray(report) ||
          !Object.hasOwn(report, 'csv') || Object.keys(report).length !== 1 ||
          typeof report.csv !== 'string') invalid('report_shape');
      if (!report.csv.trim()) invalid('empty_csv');
      if (!isWellFormed(report.csv)) invalid('invalid_unicode');
      const {headers, rows} = parse(report.csv);
      validateNumbers(headers, rows);
      files.push({index, bytes:byteSize(report.csv), rows:rows.length, columns:headers.length});
    } catch (error) {
      const code = error instanceof Invalid ? error.code : 'check_unavailable';
      return {ok:false, index, code, error:messages[code]};
    }
  }
  const body = JSON.stringify({reports});
  const totalBytes = byteSize(body);
  if (totalBytes > bodyLimit)
    return {ok:false, index:null, code:'body_size', error:messages.body_size,
      total_bytes:totalBytes};
  return {ok:true, total_bytes:totalBytes, files};
}

export const preflightLimits = Object.freeze({csv_bytes:csvLimit, body_bytes:bodyLimit,
  max_reports:reportLimit});
