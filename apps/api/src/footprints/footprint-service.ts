// The designer's footprint shapes as the engine builds them, for the map to show while they are drawn. Stateless:
// no zone or rules are needed, only the shapes.
import type { Footprint, FootprintPreview } from '@massing/contracts';
import type { DesignEngine } from '@massing/engine';
import { UnprocessableError } from '../http/errors.js';

export class FootprintService {
  constructor(private readonly engine: DesignEngine) {}

  preview(shapes: Footprint): FootprintPreview {
    const result = this.engine.previewFootprint(shapes);
    if ('ok' in result) throw new UnprocessableError(result.error, result.code);
    return result;
  }
}
