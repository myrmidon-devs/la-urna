// Genera dist/index.html: una sola página con todo dentro (JS y CSS).
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const { version } = JSON.parse(await readFile('package.json', 'utf8'));

async function bundle() {
  const out = await build({
    entryPoints: ['src/main.tsx'],
    bundle: true,
    write: false,
    format: 'iife',
    target: ['es2020', 'safari15'],
    jsx: 'automatic',
    charset: 'utf8',
    define: { 'process.env.NODE_ENV': '"production"', __VERSION__: JSON.stringify(version.replace(/\.0$/, '')) },
  });
  // "</script" dentro del código cerraría la etiqueta antes de tiempo.
  const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const video = await readFile('assets/intro.mp4', 'base64');
  const still = await readFile('assets/intro-final.png', 'base64');
  const css = await readFile('src/styles.css', 'utf8');
  const html = (await readFile('index.html', 'utf8'))
    .replace('/*__CSS__*/', () => css)
    .replace('/*__STILL__*/', () => `data:image/png;base64,${still}`)
    .replace('/*__VIDEO__*/', () => video)
    .replace('/*__JS__*/', () => js);
  await mkdir('dist', { recursive: true });
  await writeFile('dist/index.html', html);
  return html;
}

const html = await bundle();
console.log(`dist/index.html · ${Math.round(html.length / 1024)} KB`);

if (process.argv.includes('--serve')) {
  // Recompila en cada visita. Escucha en la red local para probar desde el móvil.
  createServer(async (_req, res) => {
    try {
      const page = await bundle();
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
    } catch (e) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }).end(String(e));
    }
  }).listen(5173, () => console.log('http://localhost:5173'));
}
