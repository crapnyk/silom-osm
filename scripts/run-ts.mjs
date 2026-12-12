// Runs a TypeScript script that imports workspace packages: bundles it with esbuild, then runs it.
// Usage: node scripts/run-ts.mjs scripts/<name>.ts [args...]
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const [entry, ...args] = process.argv.slice(2);
if (!entry) { console.error('usage: node scripts/run-ts.mjs <script.ts> [args...]'); process.exit(2); }
const outfile = path.join(os.tmpdir(), `run-ts-${process.pid}.mjs`);
await build({
  entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', target: 'node20', outfile, logLevel: 'warning',
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
const r = spawnSync(process.execPath, [outfile, ...args], { stdio: 'inherit' });
process.exit(r.status ?? 1);
