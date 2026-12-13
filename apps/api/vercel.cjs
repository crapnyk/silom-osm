// Entrypoint of the Vercel `api` service (vercel.json). It lives in the repo because Vercel checks that the
// entrypoint exists before building; the build (build.mjs) then writes dist/vercel.cjs, the self-contained handler
// (src/vercel.ts bundled with the workspace packages). CommonJS, because Vercel loads the bundled entry as CommonJS.
const handler = require('./dist/vercel.cjs');
module.exports = handler.default ?? handler;
