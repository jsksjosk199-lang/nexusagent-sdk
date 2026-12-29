import { assess, compare, inspect, limits, units, validColumns } from './core.mjs';

export const version = Object.freeze({ schema: 'nexus.stock-watch.replay/v1', checker: 'stock-watch/1' });
export const maxBytes = 2 * 1024 * 1024;

export function policies(gross, removed, trialGross, trialRemoved) {
  return {
    current: limits(gross, removed),
    proposed: limits(trialGross, trialRemoved),
  };
}

export function snapshot(csv, key = 'sku', measure = 'stock') {
  if (!validColumns(key, measure) || new TextEncoder().encode(csv).length > maxBytes)
    throw new Error('Invalid input.');
  return inspect(csv, key, measure);
}

// Both decisions use the same measurements, even if a source file changes later.
export function evaluate(before, after, rules) {
  const { decision, reasons, ...metrics } = compare(before, after, rules.current);
  return classify(metrics, rules, { decision, reasons });
}

// The browser can discard the source rows immediately and re-score aggregates on edits.
export function classify(metrics, rules, current = assess(units(metrics.gross), metrics.removed, rules.current)) {
  const proposed = assess(units(metrics.gross), metrics.removed, rules.proposed);
  const effect = current.decision === proposed.decision ? 'unchanged' :
    current.decision === 'review' ? 'would_clear' : 'would_add';
  return { current, proposed, effect, metrics };
}

// Build the limited receipt by selection, never by deleting fields from a full report.
export function receipt(rules, results, details = false) {
  if (results.length < 1 || results.length > 31) throw new Error('Expected 1 to 31 checks.');
  const { current, proposed } = rules;
  const checks = results.map(r => {
    const verdict = v => ({ decision: v.decision, reasons: [...v.reasons] });
    const check = { current: verdict(r.current), proposed: verdict(r.proposed), effect: r.effect };
    if (details) check.metrics = r.metrics;
    return check;
  });
  const summary = {
    checks: checks.length,
    current_holds: checks.filter(c => c.current.decision === 'review').length,
    proposed_holds: checks.filter(c => c.proposed.decision === 'review').length,
    would_clear: checks.filter(c => c.effect === 'would_clear').length,
    would_add: checks.filter(c => c.effect === 'would_add').length,
  };
  return {
    ...version,
    decision: summary.current_holds ? 'review' : 'pass',
    policy_changed: current.max_gross !== proposed.max_gross || current.max_removed !== proposed.max_removed,
    summary, checks, ...(details ? { limits: { current, proposed } } : {}),
  };
}
