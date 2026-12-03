import { build } from 'esbuild';
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const images = {};
const files = [
  'battle/roman/field', 'battle/roman/kamixin-road', 'battle/roman/cz-highlands', 'battle/roman/cz-highlands-demolished',
  'battle/roman/soldiers-pike-cavalry', 'battle/roman/soldiers-special-siege',
  'battle/roman/cavalry-ally-bearings', 'battle/roman/pike-ally-bearings',
  'battle/roman/cavalry-bearings', 'battle/roman/pike-bearings',
  'civilizations/rome/units/portraits/cavalry-t1-realistic', 'civilizations/rome/units/portraits/pike-t1-realistic',
  'ui/cz-command-wood', 'ui/hero-bronze-frame',
].map(file => file + '.webp');
for (const file of await readdir(path.join(root, 'public/assets/battle/roman/siege')))
  if (file.endsWith('.webp')) files.push('battle/roman/siege/' + file);
for (const file of files) {
  const bytes = await readFile(path.join(root, 'public/assets', file));
  images['/assets/' + file] = 'data:image/webp;base64,' + bytes.toString('base64');
}

const options = { absWorkingDir: root, bundle: true, write: false, minify: true, target: 'es2020' };
const js = await build({ ...options, entryPoints: ['src/review/battle.ts'], format: 'iife',
  define: { TDVM_PLAYTEST_IMAGES: 'window.fieldImages' } });
const styles = await build({ ...options, entryPoints: ['src/ui/styles/game.css'], external: ['/assets/*', 'https://*'] });
const css = styles.outputFiles[0].text.replace(/@import[^;]*;/g, '')
  .replace(/url\((['"]?)(\/assets\/[^)'"]+)\1\)/g, (_, quote, url) => images[url] ? 'url(' + images[url] + ')' : 'none');
const html = (await readFile(path.join(root, 'battle-review.html'), 'utf8'))
  .replace(/<option value="(?!melee-|rider-|battle")[^"]*">[^<]*<\/option>/g, '')
  .replace('<a href="./unit-lab.html">Thao trường</a>', '')
  .replace('<link rel="stylesheet" href="/src/ui/styles/game.css" />', () => '<style>' + css + '</style>')
  .replace('<script type="module" src="/src/review/battle.ts"></script>', () =>
    '<script>window.fieldImages=' + JSON.stringify(images) + ';' +
    js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') + '</script>');
const output = path.join(root, '../../playtest');
await mkdir(output, { recursive: true });
await writeFile(path.join(output, 'Kamixin-20v20.html'), html);
