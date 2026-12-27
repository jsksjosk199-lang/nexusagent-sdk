// Stock Watch arithmetic and input checks, shared by the CLI and offline viewer.
// No filesystem, network, clock or environment access in this module.
export class WatchError extends Error {}

export function limits(gross, removed) {
  if (typeof gross !== 'string' || !/^\d{1,24}(?:\.\d{1,12})?$/.test(gross) ||
      typeof removed !== 'string' || !/^\d{1,5}$/.test(removed) || Number(removed) > 50000)
    throw new WatchError('Invalid limits.');
  return { max_gross: decimal(units(gross)), max_removed: Number(removed) };
}

export function validColumns(key, measure) {
  return [key, measure].every(h => typeof h === 'string' && h.trim() && h.length <= 128 && !/[\r\n\t]/.test(h)) &&
    key.toLowerCase() !== measure.toLowerCase();
}

// Only accept two columns to avoid accidentally uploading other stock-export fields.
export function inspect(csv, key, measure) {
  if (/n(?:xag|x|r)_[a-f0-9]{64}/i.test(csv)) throw new WatchError('Possible credential in input.');
  const lines = csv.split(/\r\n?|\n/).filter(Boolean);
  if (lines.length < 2 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(csv))
    throw new WatchError('Use a header and at least one data row in each file.');
  const cells = line => {
    const pair = /^("(?:[^"]|"")*"|[^",]*),("(?:[^"]|"")*"|[^",]*)$/.exec(line);
    if (!pair) throw new WatchError('Use exactly two CSV columns and one line per record.');
    return pair.slice(1).map(v => v.startsWith('"') ? v.slice(1, -1).replaceAll('""', '"') : v);
  };
  const headers = cells(lines.shift()).map(name => name.trim().normalize('NFC'));
  if (!headers.includes(key) || !headers.includes(measure))
    throw new WatchError('Both files must have the selected key and measure headers.');
  if (lines.length > 50000) throw new WatchError('Use at most 50000 data rows per file.');
  const ids = new Map();
  for (const line of lines) {
    const row = cells(line);
    const id = row[headers.indexOf(key)];
    if (!id.trim() || ids.has(id)) throw new WatchError('IDs must be nonblank and unique in each file.');
    if (!/^-?\d{1,24}(?:\.\d{1,12})?$/.test(row[headers.indexOf(measure)]))
      throw new WatchError('Use plain decimal measures with up to 24 whole and 12 fractional digits.');
    ids.set(id, units(row[headers.indexOf(measure)]));
  }
  return ids;
}

// Keep comparisons exact, including threshold values with twelve fractional digits.
export function units(text) {
  if (typeof text !== 'string' || !/^-?\d{1,32}(?:\.\d{1,12})?$/.test(text))
    throw new WatchError('Invalid amount in the NEXUS response.');
  const [whole, fraction = ''] = text.split('.');
  return BigInt(whole + fraction.padEnd(12, '0'));
}

function decimal(value) {
  const digits = (value < 0n ? -value : value).toString().padStart(13, '0');
  const fraction = digits.slice(-12).replace(/0+$/, '');
  return (value < 0n ? '-' : '') + digits.slice(0, -12) + (fraction ? '.' + fraction : '');
}

// Recompute the expected counts and amounts directly from the two input maps.
// Missing IDs still count as additions/removals when their quantity is zero.
export function compare(before, after, input) {
  let oldTotal = 0n, newTotal = 0n, gains = 0n, losses = 0n;
  let added = 0, removed = 0, changed = 0, unchanged = 0;
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(id) ?? 0n, current = after.get(id) ?? 0n;
    oldTotal += old;
    newTotal += current;
    if (!before.has(id)) added++;
    else if (!after.has(id)) removed++;
    else if (old !== current) changed++;
    else unchanged++;
    if (current > old) gains += current - old;
    else losses += old - current;
  }
  return { ...assess(gains + losses, removed, input), before_rows: before.size,
    after_rows: after.size, before_total: decimal(oldTotal), after_total: decimal(newTotal),
    net: decimal(newTotal - oldTotal), gross: decimal(gains + losses), gains: decimal(gains),
    losses: decimal(losses), removed, added, changed, unchanged };
}

export function assess(gross, removed, input) {
  const reasons = [];
  if (gross > units(input.max_gross)) reasons.push('gross_limit');
  if (removed > input.max_removed) reasons.push('removed_limit');
  return { decision: reasons.length ? 'review' : 'pass', reasons };
}
