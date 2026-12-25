// Generate the component notices from the locked Windows dependency tree and installed UI packages. Supplement
// crates that omit their license text.
import {execFileSync} from 'node:child_process';
import {readFileSync, readdirSync, writeFileSync, existsSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const run = args => execFileSync('cargo', args, {cwd: root, encoding: 'utf8', maxBuffer: 1 << 28});
const used = new Set(run(['tree', '--locked', '--target', 'x86_64-pc-windows-msvc', '-e', 'normal', '--prefix', 'none', '-f', '{p}'])
  .split('\n').map(line => line.split(' ').slice(0, 2).join(' ')).filter(Boolean));
const all = JSON.parse(run(['metadata', '--locked', '--format-version', '1', '--filter-platform', 'x86_64-pc-windows-msvc'])).packages;
const parts = all.filter(p => p.source && used.has(`${p.name} v${p.version}`))
  .map(p => ({name: p.name, version: p.version, terms: p.license, from: p.repository, folder: dirname(p.manifest_path)}));
for (const name of ['react', 'react-dom', 'scheduler', 'loose-envify', 'js-tokens']) {
  const folder = join(root, 'ui/node_modules', name);
  if (!existsSync(folder)) continue;
  const p = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  parts.push({name, version: p.version, terms: p.license, from: p.repository?.url || p.repository, folder});
}
// Some crates do not publish their workspace's license in their registry package.
// The supplement also covers the SDK loader linked statically by webview2-com-sys.
const supplemented = new Set(['dasp_sample@0.11.0', 'webview2-com@0.39.1', 'webview2-com-sys@0.39.1', 'webview2-com-macros@0.8.1']);
const supplement = readFileSync(join(root, 'ui/tooling/notices-supplement.txt'), 'utf8').replace(/\r\n/g, '\n');
const texts = new Map(), rows = [], missing = [];
const look = (folder, deep) => readdirSync(folder, {withFileTypes: true}).flatMap(e => e.isDirectory()
  ? deep && !/^(tests?|examples|bench|target|\.git)$/.test(e.name) ? look(join(folder, e.name), deep) : []
  : /^(licen[cs]e|copying|notice|unlicense|copyright)/i.test(e.name) && !/\.(rs|py|c|h)$/.test(e.name) ? [join(folder, e.name)] : []);
for (const p of parts.sort((a, b) => a.name.localeCompare(b.name))) {
  // Include the licenses of C++ libraries embedded in the speech crate.
  const files = look(p.folder, /transcribe|ggml/.test(p.name));
  if (!files.length && !supplemented.has(p.name + '@' + p.version)) missing.push(p.name + '@' + p.version);
  rows.push(`${p.name} ${p.version} — ${p.terms || 'see its text'} — ${p.from || ''}`);
  for (const file of files) {
    const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim();
    texts.set(text, [...(texts.get(text) || []), p.name]);
  }
}
if (missing.length) throw Error(`No terms: ${missing}`);
writeFileSync(process.argv[2], `Moonie contains these components.\n\n${rows.join('\n')}\n\nMaterial Icons — Apache-2.0 — https://github.com/google/material-design-icons\n\n`
  + [...texts].map(([text, names]) => `${'='.repeat(78)}\n${[...new Set(names)].join(', ')}\n${'='.repeat(78)}\n\n${text}\n`).join('\n') + supplement);
console.log(rows.length, 'components,', texts.size, 'texts');
