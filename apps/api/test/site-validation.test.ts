import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DesignEngine, ProgramCatalog } from '@massing/engine';
import { FileRuleSource } from '@massing/rules/node';
import { GeoJsonParcelSource, SiteScreener, type ParcelCollection } from '@massing/site';
import { FileZoneResolver } from '../src/zones/file-zone-resolver';
import { SiteService } from '../src/sites/site-service';

const repo = path.resolve(__dirname, '../../..');
const parcels = new GeoJsonParcelSource(
  JSON.parse(fs.readFileSync(path.join(repo, 'fixtures/parcels/silom-mock.geojson'), 'utf8')) as ParcelCollection,
);
const rules = new FileRuleSource(path.join(repo, 'rules'));
const programs = new ProgramCatalog();
const engine = new DesignEngine();
const zones = new FileZoneResolver(path.join(repo, 'rules/zones'));

describe('site integrity checks', () => {
  it('omits candidates intersecting the active building snapshot and returns validation provenance', async () => {
    const first = (await parcels.inBounds([100.5225, 13.7195, 100.541, 13.73]))[0];
    const service = new SiteService({
      parcels, zones, rules, programs, screener: new SiteScreener(engine),
      maxSites: 500, zoneConcurrency: 8,
      buildingChecker: {
        async check() {
          return {
            snapshotId: 'snapshot-17',
            snapshotFetchedAt: '2026-12-12T00:00:00.000Z',
            conflicts: new Set([first.id]),
          };
        },
      },
    });

    const result = await service.list([100.5225, 13.7195, 100.541, 13.73], 'condo');
    expect(result.validation).toEqual({
      buildingContext: 'checked',
      snapshotId: 'snapshot-17',
      snapshotFetchedAt: '2026-12-12T00:00:00.000Z',
      excludedBuildingConflicts: 1,
    });
    expect(result.sites.some((site) => site.parcel.id === first.id)).toBe(false);
    expect(result.sites.every((site) => site.screen.zoneCoverage.status !== 'unavailable')).toBe(true);
  });
});
