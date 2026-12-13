// Entrypoint of the Vercel `api` service (vercel.json). It lives in the repo because Vercel checks that the
// entrypoint exists before building; the build (build.mjs) then writes dist/vercel.mjs, the self-contained handler
// (src/vercel.ts bundled with the workspace packages), which this file re-exports.
export { default } from './dist/vercel.mjs';
