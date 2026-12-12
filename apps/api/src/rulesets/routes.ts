import type { RuleSource } from '@massing/rules';
import { NotFoundError } from '../http/errors.js';
import { sendJson } from '../http/http.js';
import type { Router } from '../http/router.js';

export function registerRulesetRoutes(router: Router, rules: RuleSource): void {
  // manifests of the packs a design would use today
  router.get('/v1/rulesets', async ({ res }) => {
    sendJson(res, 200, (await rules.load()).map((p) => p.manifest));
  });

  router.get('/v1/rulesets/:pack/:version', async ({ res, params }) => {
    const packs = await rules.load({ [params.pack]: params.version });
    const pack = packs.find((p) => p.manifest.id === params.pack && p.manifest.version === params.version);
    if (!pack) throw new NotFoundError(`No rule pack ${params.pack}@${params.version}.`);
    sendJson(res, 200, pack);
  });
}
