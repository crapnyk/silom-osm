// Node only: reads rules/<pack>/<version>/pack.json. Used by tests and offline runs.
import fs from 'node:fs/promises';
import path from 'node:path';
import { RulePack } from '@massing/contracts';
import type { RuleSource } from './rule-source';

export class FileRuleSource implements RuleSource {
  constructor(private readonly rootDir: string, private readonly skip: string[] = ['zones']) {}

  async load(): Promise<RulePack[]> {
    const packs: RulePack[] = [];
    for (const id of (await fs.readdir(this.rootDir)).sort()) {
      if (this.skip.includes(id)) continue;
      for (const version of (await fs.readdir(path.join(this.rootDir, id))).sort()) {
        const file = path.join(this.rootDir, id, version, 'pack.json');
        const parsed = RulePack.safeParse(JSON.parse(await fs.readFile(file, 'utf8')));
        if (!parsed.success) throw new Error(`${file} is not a valid rule pack: ${parsed.error.issues[0]?.message}`);
        packs.push(parsed.data);
      }
    }
    return packs;
  }
}
