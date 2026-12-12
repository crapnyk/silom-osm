// Bundles the API and the workspace packages it uses into one Node file.
import { rmSync } from 'node:fs';
import { build } from 'esbuild';

// start clean so files from older builds never linger
rmSync('dist', { recursive: true, force: true });

await build({
  entryPoints: ['src/server.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: 'dist/server.js',
  sourcemap: true,
  // clipper-lib is CommonJS; give bundled CommonJS a real require
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: 'info',
});
