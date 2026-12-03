import { build } from 'esbuild';
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.resolve(root, '../../playtest');
const images = {};
async function embed(file) {
  const bytes = await readFile(path.join(root, 'public/assets', file));
  images['/assets/' + file] = 'data:image/webp;base64,' + bytes.toString('base64');
}

for (const dir of ['rome', 'egypt', 'persia', 'zhongguo']) {
  const portraits = 'civilizations/' + dir + '/units/portraits';
  for (const name of await readdir(path.join(root, 'public/assets', portraits))) {
    if (name.endsWith('-realistic.webp')) await embed(portraits + '/' + name);
  }
}
for (const file of [
  'roman/pike-bearings', 'roman/cavalry-bearings', 'roman/pike-ally-bearings', 'roman/cavalry-ally-bearings',
  'roman/field', 'roman/soldiers-motion', 'roman/soldiers-combat', 'roman/soldiers-pike-cavalry',
  'roman/soldiers-special-siege', 'heroes/commanders-actions', 'heroes/infantry-actions',
  'heroes/directional-actions', 'persia/soldiers', 'zhongguo/soldiers', 'egypt/soldiers',
]) await embed('battle/' + file + '.webp');
for (const file of ['icons/skill_charge', 'ui/cz-command-wood', 'ui/hero-bronze-frame','ui/auth-background']) {
  await embed(file + '.webp');
}
const shared = { absWorkingDir: root, bundle: true, minify: true, write: false, target: 'es2020' };
const js = await build({ ...shared, entryPoints: ['src/review/unit-lab.ts'], format: 'iife',
  define: { TDVM_PLAYTEST_IMAGES: JSON.stringify(images) } });
const css = await build({ ...shared, entryPoints: ['src/ui/styles/game.css'], external: ['/assets/*', 'https://*'] });
const html = (await readFile(path.join(root, 'unit-lab.html'), 'utf8'))
  .replace('<link rel="stylesheet" href="/src/ui/styles/game.css">', () => '<style>' + css.outputFiles[0].text.replace(/@import\s*(?:"[^"]*"|'[^']*');/g, '') + '</style>')
  .replace(/url\((['"]?)(\/assets\/[^)'"]+)\1\)/g, (original, quote, url) => images[url] ? 'url(' + images[url] + ')' : original)
  .replace('<script type="module" src="/src/review/unit-lab.ts"></script>', () =>
    '<script>' + js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') + '</script>');
await mkdir(path.join(output, 'Thao-truong'), { recursive: true });
await writeFile(path.join(output, 'Thao-truong/Thao-truong.html'), html);
execFileSync('python3', ['-c', [
  'import zipfile, sys',
  'with zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED) as archive:',
  '    archive.write(sys.argv[2], "Thao-truong.html")',
].join('\n'), path.join(output, 'Thao-truong.zip'), path.join(output, 'Thao-truong/Thao-truong.html')]);
