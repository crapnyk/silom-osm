// Bundles the API and the workspace packages it uses (raw TypeScript) into self-contained Node files:
// dist/server.js, the local server, and dist/vercel.cjs, the request handler the Vercel `api` service runs.
// The rule packs and mock parcels the API reads from files are copied to dist/data beside them.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = path.resolve(import.meta.dirname, '..', '..');

// start clean so files from older builds never linger
rmSync('dist', { recursive: true, force: true });

const common = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  sourcemap: true,
  // clipper-lib is CommonJS; give bundled CommonJS a real require
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: 'info',
};
await build({ ...common, entryPoints: ['src/server.ts'], outfile: 'dist/server.js' });
// the serverless handler carries the mock parcels inside the bundle, so it reads no file at start-up
// CommonJS: Vercel bundles the service entrypoint into a server.js that it loads as CommonJS
await build({
  ...common, format: 'cjs', banner: {}, entryPoints: ['src/vercel.ts'], outfile: 'dist/vercel.cjs', loader: { '.geojson': 'json' },
});

mkdirSync('dist/data', { recursive: true });
cpSync(path.join(root, 'rules'), 'dist/data/rules', { recursive: true });
cpSync(path.join(root, 'fixtures', 'parcels', 'silom-mock.geojson'), 'dist/data/parcels.geojson');
