// Everything in this viewer stays in the open document. Keep only measured changes
// between edits. Never put a filename, header, row, exception or ID into the JSON.
const el = id => document.getElementById(id);
const put = (id, text) => { el(id).textContent = text; };
const fields = ['gross', 'removed', 'testGross', 'testRemoved'];
const [initial, changed] = example;
const reordered = 'stock,sku\n10,K11\n20,C05\n40,A12\n30,B07\n';
const withZero = initial.trimEnd() + '\nZ99,0\n';
const moved = 'sku,stock\nA12,25\nB07,45\nC05,20\nK11,10\n';
const samples = [
  { data: [initial, changed], story: 'C05 disappears and D09 appears. Both exports still total 100 units.' },
  { data: [initial, reordered], story: 'Only the row and column order changed. All four products are still present.' },
  { data: [withZero, initial], story: 'Z99 drops out at zero stock. There is no movement, but a product is missing.' },
  { data: [withZero, initial, moved], story: 'First a zero-stock ID disappears. Next, 15 units move between products. Try switching which rule is stricter.' },
];
const zero = policies('0', '0', '0', '0');
let custom = false, confirmed = false, files = [], measures = [], labels = [], epoch = 0, pending, shared;

function invalidate(title, detail) {
  shared = null;
  el('download').disabled = true;
  el('result').hidden = el('disclosure').hidden = true;
  el('invalid').hidden = false;
  put('json', '');
  put('invalidTitle', title);
  put('notice', detail);
}

function verdict(decision) {
  const span = document.createElement('span');
  span.className = decision === 'review' ? 'badge hold' : 'badge';
  span.textContent = decision === 'review' ? 'Hold' : 'Pass';
  return span;
}

function row(name, actual, limit, reason, check, rules) {
  const tr = el('checks').insertRow();
  tr.insertCell().textContent = name;
  tr.insertCell().textContent = actual;
  for (const side of ['current', 'proposed']) {
    const td = tr.insertCell();
    if (!limit) { td.append(verdict(check[side].decision)); continue; }
    td.textContent = '≤ ' + rules[side][limit];
    const over = check[side].reasons.includes(reason);
    if (over) td.className = 'breach';
    const small = document.createElement('span');
    small.className = 'sub';
    small.textContent = over ? 'Over limit' : 'Within limit';
    td.append(small);
  }
}

function render() {
  if (!measures.length) return;
  let rules;
  try {
    rules = policies(...fields.map(id => el(id).value.trim()));
  } catch {
    invalidate('Check the limits', 'Use nonnegative numbers with a decimal point if needed. Missing IDs must be integers from 0 to 50,000. Gross limits allow 24 whole and 12 fractional digits.');
    return;
  }
  const results = measures.map(m => classify(m, rules));
  const output = receipt(rules, results);
  const s = output.summary;
  const i = Math.max(0, el('choose').selectedIndex);
  const check = results[i];
  const m = check.metrics;
  for (const [n, result] of results.entries()) {
    const suffix = { would_add: 'new hold', would_clear: 'would clear', unchanged: result.current.decision };
    el('choose').options[n].textContent = labels[n] + ' · ' + suffix[result.effect];
  }
  const changedCount = s.would_clear + s.would_add;
  const hold = output.decision === 'review';
  put('range', (custom ? 'Local files' : 'Example') + '  /  ' + s.checks + (s.checks === 1 ? ' comparison' : ' comparisons'));
  el('status').className = hold ? 'badge hold' : 'badge';
  put('status', hold ? 'Current: hold' : 'Current: pass');
  let title, detail;
  if (!output.policy_changed) {
    title = 'The limits match';
    detail = 'Both checks apply the same rules. Change a proposed limit to test a different outcome.';
  } else if (!changedCount) {
    title = 'Same decisions under both rules';
    detail = hold ? 'Every existing hold stays in place. No new holds appear.' :
      'All comparisons pass both sets of limits. Check the source data separately before publishing.';
  } else if (s.would_clear && s.would_add) {
    title = s.current_holds === s.proposed_holds ? 'Same count, different holds' : 'Some holds move to different reports';
    detail = 'The proposed rules would clear ' + s.would_clear + ' and add ' + s.would_add + '. Inspect each comparison before changing the rules.';
  } else if (s.would_clear) {
    title = s.would_clear === 1 ? 'One hold would clear' : s.would_clear + ' holds would clear';
    detail = s.proposed_holds
      ? 'Some reports would still be on hold under the proposed limits. Current rules still apply.'
      : 'The proposed limits would let the same data through. Current rules still require review.';
  } else {
    title = s.would_add === 1 ? 'One new hold would appear' : s.would_add + ' new holds would appear';
    detail = 'A stricter limit would flag a report that currently passes. The proposed rule is only a preview.';
  }
  put('heading', title);
  put('explain', detail);
  put('holds', s.current_holds);
  put('trialHolds', s.proposed_holds);
  put('clear', s.would_clear);
  put('add', s.would_add);
  put('comparison', results.length > 1 ? 'Check ' + (i + 1) + ' of ' + results.length : 'Rule check');
  put('context', 'Stock ' + m.before_total + ' → ' + m.after_total + ' units · Net change ' + m.net +
    ' · Gained ' + m.gains + ' · Lost ' + m.losses);
  el('checks').replaceChildren();
  row('Gross change', m.gross, 'max_gross', 'gross_limit', check, rules);
  row('Missing IDs', m.removed, 'max_removed', 'removed_limit', check, rules);
  row('Decision', '', null, null, check, rules);
  shared = JSON.stringify(output, null, 2) + '\n';
  put('json', shared);
  el('invalid').hidden = true;
  el('download').disabled = el('result').hidden = el('disclosure').hidden = false;
}

function dateOf(file) {
  if (!/^\d{4}-\d\d-\d\d\.csv$/.test(file.name)) return null;
  const date = file.name.slice(0, 10);
  const time = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date ? time : null;
}

function clearResults() {
  epoch++;
  clearTimeout(pending);
  measures = [];
  labels = [];
  el('choose').replaceChildren();
  el('checks').replaceChildren();
  put('context', '');
  el('audit').open = false;
  put('order', '');
  el('confirm').hidden = el('swap').hidden = true;
  invalidate('Reading snapshots…', 'The previous results have been cleared.');
}

async function loadSnapshots() {
  clearResults();
  const ticket = epoch;
  const source = custom ? files : samples[el('scenario').selectedIndex].data;
  if (source.length < 2 || source.length > 32) {
    invalidate('Choose 2 to 32 files', 'Use two snapshots or a consecutive series of daily exports.');
    return;
  }
  const dates = custom && source.every(f => dateOf(f) !== null);
  if (custom && source.length === 2 && source[0].name === source[1].name) {
    invalidate('Choose distinct exports', 'Use different names for the before and after files so their order is clear.');
    return;
  }
  if (custom && source.length > 2) {
    const today = new Date().toISOString().slice(0, 10);
    if (!dates || source.some((f, i) => f.name.slice(0, 10) >= today ||
        (i && dateOf(f) - dateOf(source[i - 1]) !== 86400000))) {
      invalidate('Check the dates', 'Use consecutive completed UTC days named YYYY-MM-DD.csv. Remove duplicate dates and fill any gaps.');
      return;
    }
  }
  if (custom && source.length === 2) {
    put('order', 'Before → after: ' + source.map(f => f.name).join(' → '));
    if (!dates) {
      el('swap').hidden = false;
      if (!confirmed) {
        el('confirm').hidden = false;
        invalidate('Confirm the order', 'The older file goes first. Reversing the files can hide a missing product.');
        return;
      }
    }
  }
  const next = [], names = [];
  let previous;
  for (let i = 0; i < source.length; i++) {
    try {
      const file = source[i];
      if (custom && file.size > maxBytes) throw new WatchError('Each file must be at most 2 MiB.');
      const data = custom ? new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()) : file;
      if (epoch !== ticket) return;
      const map = custom ? snapshot(data, el('key').value, el('measure').value) : snapshot(data);
      if (previous) {
        next.push(evaluate(previous, map, zero).metrics);
        names.push(dates ? file.name.slice(0, 10) : 'Day ' + i + ' → ' + (i + 1));
      }
      previous = map;
    } catch (e) {
      if (ticket !== epoch) return;
      invalidate('Check snapshot ' + (i + 1), e instanceof WatchError ? e.message :
        'Check the file, UTF-8 encoding and column names. No partial result was saved.');
      return;
    }
  }
  measures = next;
  labels = names;
  el('choose').replaceChildren(...labels.map(x => new Option(x)));
  el('choose').hidden = labels.length === 1;
  render();
}

function setExample() {
  const i = el('scenario').selectedIndex;
  const values = i === 3 ? ['40', '0', '10', '1'] : ['10', '0', '70', '1'];
  fields.forEach((id, n) => { el(id).value = values[n]; });
  put('story', samples[i].story);
  loadSnapshots();
}

function toggle(useFiles) {
  custom = useFiles;
  el('demo').setAttribute('aria-pressed', String(!custom));
  el('custom').setAttribute('aria-pressed', String(custom));
  el('samples').hidden = custom;
  el('local').hidden = !custom;
  files = [];
  el('files').value = '';
  confirmed = false;
  el('key').value = 'sku';
  el('measure').value = 'stock';
  if (custom) {
    fields.forEach(id => { el(id).value = ''; });
    loadSnapshots();
  } else setExample();
}

el('demo').onclick = () => { if (custom) toggle(false); };
el('custom').onclick = () => { if (!custom) toggle(true); };
el('reset').onclick = () => { el('scenario').selectedIndex = 0; toggle(false); };
el('scenario').onchange = setExample;
el('choose').onchange = render;
el('files').onchange = e => {
  confirmed = false;
  files = [...e.target.files];
  if (files.every(f => dateOf(f) !== null)) files.sort((a, b) => dateOf(a) - dateOf(b));
  loadSnapshots();
};
el('swap').onclick = () => { files.reverse(); confirmed = false; loadSnapshots(); };
el('confirm').onclick = () => { confirmed = true; loadSnapshots(); };
for (const id of ['key', 'measure']) el(id).oninput = () => {
  clearResults();
  pending = setTimeout(loadSnapshots, 250);
};
for (const id of fields) el(id).oninput = render;
el('match').onclick = () => {
  el('testGross').value = el('gross').value;
  el('testRemoved').value = el('removed').value;
  render();
};
el('download').onclick = () => {
  if (!shared) return;
  const url = URL.createObjectURL(new Blob([shared], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'nexus-stock-watch.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
};
toggle(false);
