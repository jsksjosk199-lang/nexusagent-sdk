// Local interpretation of one complete batch. No persistent replay store.
function add(a, b) {
  if (!Number.isSafeInteger(a + b)) throw new RangeError('Unsafe total');
  return a + b;
}

export function sessionTotal(rows, count_kind) {
  if (count_kind != null && !['delta', 'cumulative'].includes(count_kind)) {
    throw new TypeError('Unknown count_kind');
  }
  const sessions = new Map();
  for (const {session_id, seq, total_events} of rows) {
    if (typeof session_id !== 'string' || !session_id.trim()) throw new TypeError('Invalid session_id');
    if (!Number.isSafeInteger(total_events) || total_events < 0) throw new TypeError('Invalid total_events');
    if (seq != null && (!Number.isSafeInteger(seq) || seq < 0)) throw new TypeError('Invalid seq');
    if (!sessions.has(session_id)) sessions.set(session_id, {reports: 0, events: new Map()});
    const session = sessions.get(session_id);
    const events = session.events;
    session.reports++;
    if (seq != null && events.has(seq) && events.get(seq) !== total_events) {
      throw new Error('Conflicting counts for the same session_id and seq');
    }
    events.set(seq ?? null, total_events);
  }

  let total = 0;
  for (const {reports, events} of sessions.values()) {
    // Check the number of original reports, even if two have identical values.
    if (reports > 1 && (!count_kind || events.has(null))) {
      return {status: 'undetermined', value: null};
    }
    if (reports === 1 || count_kind === 'delta') {
      for (const n of events.values()) total = add(total, n);
    } else {
      let latest = -1;
      for (const seq of events.keys()) latest = Math.max(latest, seq);
      total = add(total, events.get(latest));
    }
  }
  return {status: 'determined', value: total};
}

// A decision about one quote needs both its selected revision and its value.
export function quoteDecision(rows, limit) {
  if (!Array.isArray(rows)) throw new TypeError('Expected an array of quote snapshots');
  if (!Number.isSafeInteger(limit) || limit < 0) throw new TypeError('Invalid limit');

  const result = sessionTotal(rows, 'cumulative');
  if (rows.some(row => row.session_id !== rows[0].session_id)) {
    throw new TypeError('Expected snapshots of one quote');
  }
  if (rows.length === 0 || rows.some(row => row.seq == null)) {
    return {status: 'undetermined', seq: null, value: null, decision: null};
  }

  const seq = rows.reduce((latest, row) => Math.max(latest, row.seq), -1);
  return {...result, seq, decision: result.value <= limit ? 'YES' : 'NO'};
}
