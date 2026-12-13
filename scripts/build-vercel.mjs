// Builds the whole site for Vercel as Build Output API v3 in .vercel/output: the web app as static files, and the
// API as one Node function at /api/* on the same origin. Run by Vercel (vercel.json) or locally to inspect.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { build } from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, '.vercel', 'output');
const fn = path.join(out, 'functions', 'api.func');
rmSync(out, { recursive: true, force: true });

// web: same-origin API
execSync('npm run build -w @massing/web', { cwd: root, stdio: 'inherit', env: { ...process.env, VITE_API_BASE_URL: '/api' } });
cpSync(path.join(root, 'apps', 'web', 'dist'), path.join(out, 'static'), { recursive: true });

// api: one bundled ESM function, with the data files it reads
await build({
  entryPoints: [path.join(root, 'apps', 'api', 'src', 'vercel.ts')],
  bundle: true, platform: 'node', format: 'esm', target: 'node22', outfile: path.join(fn, 'index.mjs'), sourcemap: true,
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: 'info',
});
mkdirSync(path.join(fn, 'data'), { recursive: true });
cpSync(path.join(root, 'rules'), path.join(fn, 'data', 'rules'), { recursive: true });
cpSync(path.join(root, 'fixtures', 'parcels', 'silom-mock.geojson'), path.join(fn, 'data', 'parcels.geojson'));
writeFileSync(path.join(fn, '.vc-config.json'), JSON.stringify({
  runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 60, memory: 1024,
}, null, 2));

writeFileSync(path.join(out, 'config.json'), JSON.stringify({
  version: 3,
  routes: [
    { src: '^/api/(.*)$', dest: '/api?__path=$1' },
    // hashed assets never change; the page itself is revalidated
    { src: '^/assets/(.*)$', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' }, continue: true },
    { handle: 'filesystem' },
    { src: '/(.*)', dest: '/index.html' },
  ],
}, null, 2));
console.log(`Vercel output written to ${path.relative(root, out)}`);
