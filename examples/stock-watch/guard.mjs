import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { readSnapshot, isEntry } from './files.mjs';
import { validColumns } from './core.mjs';
import { evaluate, maxBytes, policies, receipt, snapshot, version } from './replay.mjs';

const text = { type: 'string' };
const options = {
  'max-gross': text, 'max-removed': text, 'try-gross': text, 'try-removed': text,
  key: text, measure: text, history: text, through: text, days: text, details: { type: 'boolean' },
};
const day = 86400000;
const dateOnly = time => new Date(time).toISOString().slice(0, 10);

function inputs(paths, values, now) {
  if (values.history === undefined) {
    if (paths.length !== 2 || values.days !== undefined || values.through !== undefined)
      throw new Error();
    return paths;
  }
  if (!values.history.trim() || paths.length || !/^(?:[1-9]|[12]\d|3[01])$/.test(values.days))
    throw new Error();
  const through = values.through ?? dateOnly(now.getTime() - day);
  const end = Date.parse(through + 'T00:00:00Z');
  const days = Number(values.days);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(through) || !Number.isFinite(end) || dateOnly(end) !== through ||
      through >= dateOnly(now) || end - days * day < Date.parse('0000-01-01T00:00:00Z')) throw new Error();
  return Array.from({ length: days + 1 }, (_, i) =>
    join(values.history, dateOnly(end - (days - i) * day) + '.csv'));
}

export async function guard(args, now = new Date()) {
  let error = 'invalid_options';
  try {
    const { positionals, values: v, tokens } = parseArgs({ args, options, tokens: true, allowPositionals: true });
    const names = tokens.filter(t => t.kind === 'option').map(t => t.name);
    if (new Set(names).size !== names.length) throw new Error();
    const { key = 'sku', measure = 'stock' } = v;
    if (!validColumns(key, measure)) throw new Error();
    const rules = policies(v['max-gross'], v['max-removed'], v['try-gross'], v['try-removed']);
    const paths = inputs(positionals, v, now);
    error = 'invalid_snapshot';
    // Read each export once, in order. A missing or corrupt day invalidates the entire run.
    const seen = new Set();
    let previous;
    const results = [];
    for (const path of paths) {
      const current = snapshot(await readSnapshot(path, maxBytes, seen), key, measure);
      if (previous) results.push(evaluate(previous, current, rules));
      previous = current;
    }
    const output = receipt(rules, results, v.details);
    return { code: output.decision === 'pass' ? 0 : 2, output };
  } catch {
    return { code: 1, output: { ...version, decision: 'error', error } };
  }
}

if (import.meta.main ?? isEntry(import.meta.url)) {
  const result = await guard(process.argv.slice(2));
  console.log(JSON.stringify(result.output));
  process.exitCode = result.code;
}
