// Build the standalone document with the same dependency-free core as the CLI.
// Redirect stdout to a local HTML file. No server or package installation needed.
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const script = async path => {
  const source = (await read(path)).replace(/^import .* from '\.\/core\.mjs';$/gm, '')
    .replace(/^export (?=class |function |const )/gm, '');
  if (/^\s*(import|export)\b/im.test(source) || /<\/script/i.test(source)) throw new Error('Unsupported source');
  return source;
};
const [shell, core, replay, viewer] = await Promise.all([
  read('viewer.template.html'), script('core.mjs'), script('replay.mjs'),
  script('viewer.mjs'),
]);
// Always embed these synthetic rows, even if local CSV files have been replaced.
const sample = JSON.stringify([
  'sku,stock\nA12,40\nB07,30\nC05,20\nK11,10\n',
  'stock,sku\n10,K11\n45,B07\n25,A12\n20,D09\n',
]).replaceAll('<', '\\u003c');
process.stdout.write(shell.replace('<!-- STOCK_WATCH_BUNDLE -->', () =>
  ['<script>', "'use strict';", core, replay, 'const example = ' + sample + ';', viewer, '</script>'].join('\n')));
