// Versioned rule packs -> one resolved ruleset with provenance. No regulatory number lives in code.
export type BuildingType = 'condo' | 'office' | 'hotel';
export type Verified = 'primary' | 'secondary' | 'to-verify';

export interface Rule {
  id: string;
  label: string;
  kind: string;
  appliesTo?: { zone?: string; buildingType?: BuildingType[] };
  value?: any;
  unit?: string;
  clause: string;
  source?: string | null;
  verified: Verified;
  [k: string]: any;
}

export interface Pack {
  manifest: {
    id: string;
    version: string;
    instrument: string;
    status: 'draft' | 'in-force' | 'superseded';
    effectiveFrom?: string;
    effectiveTo?: string | null;
    sources?: string[];
    changelog?: string;
  };
  rules: Rule[];
}

export interface ResolvedRule extends Rule {
  pack: string; // id@version
}

export interface ResolvedRuleset {
  zone: string;
  buildingType: BuildingType;
  packs: string[];
  rules: Record<string, ResolvedRule>;
  hash: string;
}

/** Choose one version per pack: the explicit selection, else the one in force. */
export function selectPacks(packs: Pack[], selection: Record<string, string> = {}): Pack[] {
  const byId = new Map<string, Pack[]>();
  for (const p of packs) byId.set(p.manifest.id, [...(byId.get(p.manifest.id) || []), p]);
  const out: Pack[] = [];
  for (const [id, versions] of byId) {
    const want = selection[id];
    const pick = want
      ? versions.find((v) => v.manifest.version === want)
      : versions.find((v) => v.manifest.status === 'in-force');
    if (pick) out.push(pick);
  }
  return out.sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));
}

function stableStringify(v: any): string {
  if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
  if (v && typeof v === 'object')
    return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}';
  return JSON.stringify(v);
}

/** FNV-1a 64-bit as hex: deterministic in browser, Deno and Node without crypto APIs. */
export function hash(s: string): string {
  let h = 0xcbf29ce484222325n;
  const p = 0x100000001b3n;
  for (let i = 0; i < s.length; i++) {
    h ^= BigInt(s.charCodeAt(i));
    h = (h * p) & 0xffffffffffffffffn;
  }
  return h.toString(16).padStart(16, '0');
}

export function resolveRules(
  packs: Pack[],
  q: { zone: string; buildingType: BuildingType; selection?: Record<string, string>; disabled?: string[] },
): ResolvedRuleset {
  const chosen = selectPacks(packs, q.selection);
  const rules: Record<string, ResolvedRule> = {};
  for (const p of chosen) {
    for (const r of p.rules) {
      if (q.disabled?.includes(r.id)) continue;
      if (r.appliesTo?.zone && r.appliesTo.zone !== q.zone) continue;
      if (r.appliesTo?.buildingType && !r.appliesTo.buildingType.includes(q.buildingType)) continue;
      rules[r.id] = { ...r, pack: `${p.manifest.id}@${p.manifest.version}` };
    }
  }
  const packIds = chosen.map((p) => `${p.manifest.id}@${p.manifest.version}`);
  return {
    zone: q.zone,
    buildingType: q.buildingType,
    packs: packIds,
    rules,
    hash: hash(stableStringify({ packIds, rules, zone: q.zone, t: q.buildingType })),
  };
}
