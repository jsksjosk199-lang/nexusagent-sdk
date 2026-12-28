import {isEntry, readSnapshot} from '../stock-watch/files.mjs';
import {buildVerifiedHandoff, OFFLINE_REPORT, SYNTHETIC_CSV} from './check.mjs';
import {checkTransactions} from './transactions.mjs';

// Only the built-in example has an independently specified report contract.
export function checkExample(report = OFFLINE_REPORT) {
  const result = checkTransactions(SYNTHETIC_CSV);
  if (result.decision !== 'pass') return result;
  const {quality, units_summary} = buildVerifiedHandoff(report);
  const {handoff} = result;
  if (handoff.units_total !== units_summary.sum ||
      handoff.unique_transactions !== quality.unique_rows ||
      handoff.quality.duplicates_removed !== quality.duplicates_removed ||
      handoff.sku_units['SKU-A'] !== 4 || handoff.sku_units['SKU-B'] !== 5) {
    throw new Error('Rows did not match the synthetic report and SKU split');
  }
  return result;
}

async function run(args) {
  if (args.length === 0) return checkExample();
  if (args.length === 2 && args[0] === '--file') {
    return checkTransactions(await readSnapshot(args[1], 2 * 1024 * 1024));
  }
  throw new Error('Usage: node revisions.mjs [--file INPUT.csv]');
}

if (isEntry(import.meta.url)) {
  try {
    const result = await run(process.argv.slice(2));
    if (result.decision === 'pass') {
      console.log(JSON.stringify(result.handoff));
    } else {
      console.error(JSON.stringify(result));
      process.exitCode = 2;
    }
  } catch (error) {
    // Never echo paths, identifiers, raw CSV, or a partial handoff.
    console.error(error.code ? 'Cannot read local UTF-8 CSV' : error.message);
    process.exitCode = 1;
  }
}
