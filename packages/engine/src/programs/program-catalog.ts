// Design assumptions per building type, loaded from data. Not law: the UI shows them as assumptions.
import { Program, ProgramEntry } from '@massing/contracts';
import defaults from './defaults.json';

export class ProgramCatalog {
  private readonly entries: ProgramEntry[];

  constructor(entries: unknown = defaults) {
    this.entries = ProgramEntry.array().parse(entries);
  }

  list(): ProgramEntry[] {
    return this.entries;
  }

  /** The building type's assumptions with any overrides applied, or null for an unknown type. */
  resolve(buildingType: string, overrides: Partial<Program> = {}): Program | null {
    const entry = this.entries.find((e) => e.buildingType === buildingType);
    return entry ? Program.parse({ ...entry.program, ...overrides }) : null;
  }
}
