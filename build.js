// Puts everything in src/ into index.html. With "alone", also writes one big file that has the face finder inside.
import { build } from 'esbuild'; import { readFileSync as read, writeFileSync } from 'fs';
const font = f => `data:font/woff2;base64,${read('font/' + f).toString('base64')}`, safe = s => s.replaceAll('</script', '<\\/script');
const js = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', write: false, legalComments: 'none' });
const html = read('src/index.src.html', 'utf8').replace('FONT_SCRIPT', font('sacramento.woff2')).replace('FONT_UI', font('figtree.woff2')).replace('SCRIPT', () => safe(js.outputFiles[0].text));
writeFileSync('index.html', html); console.log('index.html', (html.length / 1024).toFixed(0) + ' KB');
if (process.argv[2]) writeFileSync(process.argv[2], html.replace('<script type="module">', () => `<script>${safe(read('vendor/models.js', 'utf8'))}</script>\n<script type="module">`));
