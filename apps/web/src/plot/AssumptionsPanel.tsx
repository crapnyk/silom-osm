import type { ProgramEntry } from '@massing/contracts';

/** Shows the building type's design assumptions as the API reports them (not law). */
export function AssumptionsPanel({ entry }: { entry: ProgramEntry | undefined }) {
  if (!entry) return null;
  const p = entry.program;
  return (
    <details className="assumptions-panel">
      <summary>Default massing assumptions (not law)</summary>
      <ul>
        <li>Ground floor: {p.groundFloorM} m</li>
        <li>Floor-to-floor: {p.floorToFloorM} m</li>
        <li>Podium: {p.podiumFloors} floors</li>
        <li>Tower plate target: {p.towerPlateM2.toLocaleString()} m²</li>
        <li>Minimum plate: {p.minPlateM2} m² and {p.minPlateWidthM} m wide</li>
        <li>Net efficiency assumption: {(p.efficiency * 100).toFixed(0)}%</li>
        <li>Target unit size: {p.unitM2 ? `${p.unitM2} m²` : 'not applicable'}</li>
        <li>Stepped slab ground coverage: {(p.slabCoverage * 100).toFixed(0)}% of the buildable area</li>
        <li>Modelling height ceiling where no rule caps height: {p.maxModelHeightM} m</li>
      </ul>
    </details>
  );
}
