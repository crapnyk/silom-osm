// Bundles the API and the workspace packages it uses (raw TypeScript) into self-contained Node files:
// - dist/main.mjs: the local server (npm start), an ES module.
// - dist/server.js: the request handler the Vercel `api` service runs, CommonJS. Vercel loads dist/server.js
//   itself as a CommonJS file (an ES module there fails with "Cannot use import statement outside a module"), so
//   the name and format are fixed; dist/package.json marks the folder CommonJS so Node agrees everywhere.
// The rule packs and mock parcels the API reads from files are copied to dist/data beside them.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = path.resolve(import.meta.dirname, '..', '..');

// start clean so files from older builds never linger
rmSync('dist', { recursive: true, force: true });

const common = { bundle: true, platform: 'node', target: 'node20', sourcemap: true, logLevel: 'info' };
await build({
  ...common,
  format: 'esm',
  // clipper-lib is CommonJS; give bundled CommonJS a real require
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  entryPoints: ['src/server.ts'],
  outfile: 'dist/main.mjs',
});
// the serverless handler carries the mock parcels inside the bundle, so it reads no file at start-up
await build({ ...common, format: 'cjs', entryPoints: ['src/vercel.ts'], outfile: 'dist/server.js', loader: { '.geojson': 'json' } });
writeFileSync('dist/package.json', `${JSON.stringify({ type: 'commonjs' })}\n`);

mkdirSync('dist/data', { recursive: true });
cpSync(path.join(root, 'rules'), 'dist/data/rules', { recursive: true });
cpSync(path.join(root, 'fixtures', 'parcels', 'silom-mock.geojson'), 'dist/data/parcels.geojson');
