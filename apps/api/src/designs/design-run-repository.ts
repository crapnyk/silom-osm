import type { DesignRun } from '@massing/contracts';

/** Stores finished runs so a link or reload can read them back. */
export interface DesignRunRepository {
  save(run: DesignRun): Promise<void>;
  get(id: string): Promise<DesignRun | null>;
}

/** Keeps the most recent runs in memory. A Supabase-backed store replaces it once runs are persisted. */
export class InMemoryDesignRunRepository implements DesignRunRepository {
  private readonly runs = new Map<string, DesignRun>();

  constructor(private readonly maxRuns: number) {}

  async save(run: DesignRun): Promise<void> {
    this.runs.set(run.id, run);
    while (this.runs.size > this.maxRuns) this.runs.delete(this.runs.keys().next().value!);
  }

  async get(id: string): Promise<DesignRun | null> {
    return this.runs.get(id) ?? null;
  }
}
