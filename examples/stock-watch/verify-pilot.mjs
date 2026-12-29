// Standalone offline check for the three documented cases. No CI hooks.
import {run} from 'node:test';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {isEntry} from './files.mjs';

const file = fileURLToPath(new URL('./pilot.test.mjs', import.meta.url));
export const required = Object.freeze([
  'ignore harmless row and column reordering',
  'one missing SKU at limits 10 and 0 returns review',
  'one missing SKU at limits 70 and 1 returns pass',
]);

export async function verify(events) {
  const passed = new Set();
  let rejected = false, complete = false;
  for await (const {type, data} of events) {
    if (type === 'test:summary' && data.file === undefined) {
      if (complete || data.success !== true || data.counts?.failed !== 0 || data.counts?.cancelled !== 0 ||
          data.counts?.skipped !== 0 || data.counts?.todo !== 0) rejected = true;
      complete = true;
    }
    if (type === 'test:fail') rejected = true;
    if (type !== 'test:pass') continue;
    if (complete || data.skip !== undefined || data.todo !== undefined) rejected = true;
    if (!required.includes(data.name)) continue;
    if (data.nesting !== 0 || data.details?.type !== 'test' || typeof data.file !== 'string' ||
        resolve(data.file) !== file || passed.has(data.name)) {
      rejected = true;
    } else {
      passed.add(data.name);
    }
  }
  const valid = !rejected && complete && passed.size === required.length;
  return {schema:'nexus.pilot/v1', decision:valid?'pass':'hold', required:required.length,
    passed:passed.size};
}

if (isEntry(import.meta.url)) {
  try {
    if (process.argv.length !== 2) throw new Error();
    const result = await verify(run({files:[file], concurrency:1, timeout:60000}));
    console.log(JSON.stringify(result));
    if (result.decision !== 'pass') process.exitCode = 1;
  } catch {
    console.error('Could not verify the pilot. Hold publication.');
    process.exitCode = 1;
  }
}
