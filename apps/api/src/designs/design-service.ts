// The one entry point for running the engine: resolve program, zone and packs, run,
// store the run. Every dependency is passed in, so tests and offline runs swap them.
import { DESIGN_RUN_SCHEMA, type DesignRequest, type DesignRun } from '@massing/contracts';
import type { DesignEngine, ProgramCatalog } from '@massing/engine';
import type { RuleSource } from '@massing/rules';
import { NotFoundError, UnprocessableError } from '../http/errors.js';
import type { ZoneResolver } from '../zones/zone-resolver.js';
import type { DesignRunRepository } from './design-run-repository.js';

export interface DesignServiceDeps {
  rules: RuleSource;
  zones: ZoneResolver;
  programs: ProgramCatalog;
  engine: DesignEngine;
  runs: DesignRunRepository;
  newId?: () => string;
  now?: () => Date;
}

export class DesignService {
  private readonly newId: () => string;
  private readonly now: () => Date;

  constructor(private readonly deps: DesignServiceDeps) {
    this.newId = deps.newId ?? (() => crypto.randomUUID());
    this.now = deps.now ?? (() => new Date());
  }

  async create(request: DesignRequest): Promise<DesignRun> {
    const { rules, zones, programs, engine, runs } = this.deps;
    const program = programs.resolve(request.buildingType, request.program);
    if (!program) throw new UnprocessableError(`Unknown building type "${request.buildingType}".`, 'unknown-building-type');

    const coverage = await zones.zoneForPlot(request.plot);
    if (coverage.status === 'outside') throw new UnprocessableError('The plot is outside every mapped planning zone.', 'outside-zones');
    if (coverage.status !== 'single-zone' || !coverage.coveringZone) {
      throw new UnprocessableError('The plot crosses mapped planning zones; split the plot or confirm its legal boundary before running feasibility.', 'zone-boundary-crossing');
    }
    const zone = coverage.coveringZone.code;
    if (request.zone && request.zone !== zone) {
      throw new UnprocessableError(`The requested zone ${request.zone} does not cover the whole plot; the mapped zone is ${zone}.`, 'zone-mismatch');
    }

    const packs = await rules.load(request.selection);
    const result = engine.run({ ...request, zone, packs, program });
    if (!result.ok) throw new UnprocessableError(result.error, result.code);

    const run: DesignRun = { schemaVersion: DESIGN_RUN_SCHEMA, id: this.newId(), createdAt: this.now().toISOString(), zone, request, result };
    await runs.save(run);
    return run;
  }

  async get(id: string): Promise<DesignRun> {
    const run = await this.deps.runs.get(id);
    if (!run) throw new NotFoundError('No design run with this id. Runs are kept for a limited time.');
    return run;
  }
}
