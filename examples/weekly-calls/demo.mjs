import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { pathToFileURL } from 'node:url';

const workflow = JSON.parse(readFileSync(new URL('./weekly-calls.json', import.meta.url), 'utf8'));

// Execute only this reviewed example. This helper is not a runner for third-party workflows.
function execute(node, items) {
  const body = workflow.nodes.find(n => n.name === node).parameters.jsCode;
  const result = runInNewContext(`(() => {\n${body}\n})()`, {
    $input: { all: () => items },
  }, { timeout: 1500, contextCodeGeneration: { strings: false, wasm: false } });
  return structuredClone(result);
}

export function sample(conflict = false) {
  return execute('Synthetic calls', [{ json: { conflict } }]);
}

export function summarize(items) {
  return execute('Weekly owner report', items)[0].json;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && args[0] !== '--conflict')) {
    console.error('Usage: node demo.mjs [--conflict]');
    process.exitCode = 1;
  } else {
    try {
      const r = summarize(sample(args.length === 1));
      const x = r.not_booked_reasons;
      console.log([
        'NEXUS  |  Weekly calls  |  Synthetic data',
        `Location ${r.location}   ${r.monday} to ${r.sunday}`,
        '',
        `PASS    ${r.received} records - ${r.replays_removed} replays = ${r.unique_calls} unique calls`,
        `${r.real_jobs} real jobs, ${r.non_job} non-job, ${r.unclassified} unclassified`,
        `${r.booked} booked, ${r.not_booked} not booked, ${r.booking_unknown} booking unknown`,
        '',
        'Why were jobs not booked?',
        `Price ${x.price}   No slot ${x.no_slot}   Other ${x.other}   Unknown ${x.unknown}`,
      ].join('\n'));
    } catch (e) {
      console.error('HOLD   ' + e.message);
      process.exitCode = 2;
    }
  }
}
