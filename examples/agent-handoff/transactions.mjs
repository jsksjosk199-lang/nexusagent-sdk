import {dedupe} from '../../skills/nexus-agent-tools/scripts/dedupe.mjs';

function checkLabel(value, field, record) {
  if (!value || value !== value.trim() || /[\p{Cc}\p{Cf}]/u.test(value)) {
    throw new Error(`Invalid ${field} at record ${record}`);
  }
}

// This gate checks one complete batch. Only exact parsed rows have been removed
// by the time the visitor runs. A second occurrence of an ID is now a revision.
export function checkTransactions(csv) {
  const byId = new Map();
  const conflicts = [];
  const {removed} = dedupe(csv, {
    onUniqueRow([id, sku, quantity], record, headers) {
      if (record === 1 && (headers.length !== 3 || headers[0] !== 'line_id' ||
          headers[1] !== 'sku' || headers[2] !== 'units')) {
        throw new Error('Expected line_id,sku,units in that order');
      }
      checkLabel(id, 'line_id', record);
      checkLabel(sku, 'sku', record);
      if (!/^[1-9][0-9]{0,6}$/.test(quantity) || Number(quantity) > 1_000_000) {
        throw new Error(`Invalid units at record ${record}`);
      }

      const first = byId.get(id);
      if (!first) {
        byId.set(id, {record, sku, quantity});
        return;
      }
      const fields = [];
      if (first.sku !== sku) fields.push('sku');
      if (first.quantity !== quantity) fields.push('units');
      conflicts.push({first: first.record, revision: record, fields});
    },
  });

  if (conflicts.length) {
    return {decision: 'review', reason: 'conflicting_revision', conflicts};
  }

  // At most 50,000 rows of 1,000,000 units each, safely within integer precision.
  const totals = new Map();
  let sum = 0;
  for (const {sku, quantity} of byId.values()) {
    const units = Number(quantity);
    totals.set(sku, (totals.get(sku) ?? 0) + units);
    sum += units;
  }
  const skus = [...totals.keys()].sort();
  return {
    decision: 'pass',
    handoff: {
      quality: {duplicates_removed: removed},
      sku_units: Object.fromEntries(skus.map(sku => [sku, totals.get(sku)])),
      unique_transactions: byId.size,
      units_total: sum,
    },
  };
}
