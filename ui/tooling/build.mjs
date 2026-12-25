import {build} from 'esbuild';
import {copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {adaptations, apply, dockPage} from './adapt.mjs';

const ui = join(dirname(fileURLToPath(import.meta.url)), '..'), companion = join(ui, 'companion'), dist = join(ui, 'dist');
const read = file => readFileSync(join(companion, file), 'utf8');
rmSync(dist, {recursive: true, force: true});
mkdirSync(dist, {recursive: true});

// Extract inline styles and body markup from each packaged dock template.
const template = (page, skin) => {
  const html = read(page);
  return {css: html.match(/<style>([\s\S]*?)<\/style>/)[1].replaceAll('../../../dist/assets/material-icons/', './'),
    body: html.match(/<body>([\s\S]*?)<\/body>/)[1], skin: read(skin)};
};
const used = new Set();
const adapt = {
  name: 'companion',
  setup(task) {
    task.onResolve({filter: /^electron$/}, () => ({path: join(ui, 'host/electron.js')}));
    task.onResolve({filter: /^node:crypto$/}, () => ({path: join(ui, 'host/crypto.js')}));
    task.onResolve({filter: /[\\/]reveal\.mjs$/}, () => ({path: join(ui, 'host/reveal.js')}));
    task.onResolve({filter: /^dock-templates$/}, () => ({path: 'dock-templates', namespace: 'made'}));
    task.onResolve({filter: /\.woff2$/}, args => ({path: args.path, external: true}));
    task.onLoad({filter: /.*/, namespace: 'made'}, () => ({loader: 'json', contents: JSON.stringify({
      media: template('src/main/mediaDock/dock.html', 'src/main/mediaDock/skin.css'),
      dictation: template('src/ipc/dictation/desktopDock.html', 'src/main/desktopDock/details.css'),
    })}));
    task.onLoad({filter: /[\\/]companion[\\/]src[\\/].*\.(js|jsx|mjs|css)$/}, args => {
      const name = relative(companion, args.path).replaceAll('\\', '/');
      if (!adaptations[name]) return;
      used.add(name);
      const loader = name.endsWith('.jsx') ? 'jsx' : name.endsWith('.css') ? 'css' : 'js';
      return {loader, contents: apply(name, readFileSync(args.path, 'utf8'), adaptations[name])};
    });
  },
};
const shared = {
  bundle: true, minify: true, outdir: dist, plugins: [adapt], logLevel: 'warning', jsx: 'automatic', target: 'chrome120',
  charset: 'utf8', legalComments: 'none', define: {'process.env.NODE_ENV': '"production"'},
  loader: {'.png': 'file', '.svg': 'file'}, assetNames: '[name]',
};
await build({...shared, entryPoints: [join(ui, 'host/dock.js')], format: 'iife'});
await build({...shared, entryPoints: {start: join(companion, 'src/renderer/desktopDock/start.js')}, format: 'esm', splitting: true, chunkNames: '[name]-[hash]'});
for (const name of Object.keys(adaptations)) if (!used.has(name)) throw Error('Unused adaptation: ' + name);

writeFileSync(join(dist, 'dock.html'), apply('dock.html', read('src/main/desktopDock/dock.html'), dockPage));
copyFileSync(join(companion, 'src/main/desktopDock/presentation.css'), join(dist, 'presentation.css'));
copyFileSync(join(companion, 'src/renderer/desktopDock/moonie/moonbat.png'), join(dist, 'moonbat.png'));
// Both entry points emit the same lyrics styles. Keep start.css.
for (const file of readdirSync(dist)) if (/^NowPlaying-.*\.css$/.test(file)) rmSync(join(dist, file));
for (const file of ['host.css', 'MaterialIcons-Regular.woff2']) copyFileSync(join(ui, 'host', file), join(dist, file));
