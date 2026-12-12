// Step 3: confirm the roads the plot faces. Road width and access decide what may be built.
import type { Frontage, Site } from '@massing/contracts';
import { FrontageEditor } from '../plot/FrontageEditor';
import { GRADE_STYLE } from '../sites/grades';
import { Alert, Badge, Card, Eyebrow, Stat } from '../ui';

interface RoadsStepProps {
  site: Site | null; // the picked candidate, or null for a drawn plot
  corners: number;
  frontages: Frontage[];
  disabled: boolean;
  onChange: (f: Frontage[]) => void;
}

const m2 = (v: number) => `${Math.round(v).toLocaleString()} m²`;

export function RoadsStep({ site, corners, frontages, disabled, onChange }: RoadsStepProps) {
  const estimated = frontages.some((f) => f.widthSource !== 'user');
  return (
    <div className="grid min-w-0 gap-4">
      {site ? (
        <Card title={site.parcel.label} actions={<Badge tone={site.screen.grade === 'high-rise' ? 'success' : 'warning'}>{GRADE_STYLE[site.screen.grade].label}</Badge>}>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Plot" value={m2(site.screen.plotAreaM2)} />
            <Stat label="Floor area" value={site.screen.maxFloorAreaM2 !== null ? m2(site.screen.maxFloorAreaM2) : '—'} hint="allowed" />
            <Stat label="Zone" value={site.screen.zone ?? '—'} hint={site.screen.zoneCoverage.accuracy ?? undefined} />
          </div>
        </Card>
      ) : <Card title="Your drawn plot"><p className="text-xs text-zinc-500">{corners} corners. Add the roads it faces below.</p></Card>}
      {estimated && <Alert tone="warning" title="Confirm road widths">Suggested widths are estimates from OpenStreetMap. Enter the legal width where you know it; it changes what may be built.</Alert>}
      <Eyebrow>Road frontages</Eyebrow>
      <FrontageEditor frontages={frontages} edgeCount={corners} disabled={disabled} onChange={onChange} />
    </div>
  );
}
