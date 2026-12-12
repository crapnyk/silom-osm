// Step 1: what the builder wants to build. The building use sets the default massing assumptions.
import type { ProgramEntry } from '@massing/contracts';
import { Building, Building2, Hotel, Store } from 'lucide-react';
import { Alert, Card, cn } from '../ui';

interface BriefStepProps {
  programs: ProgramEntry[];
  buildingType: string;
  disabled: boolean;
  onBuildingType: (t: string) => void;
}

const ICONS = [Building2, Hotel, Store, Building];

export function BriefStep({ programs, buildingType, disabled, onBuildingType }: BriefStepProps) {
  const entry = programs.find((p) => p.buildingType === buildingType);
  const p = entry?.program;
  return (
    <div className="grid min-w-0 gap-4">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Building use">
        {programs.map((x, i) => {
          const Icon = ICONS[i % ICONS.length];
          const on = x.buildingType === buildingType;
          return (
            <button key={x.buildingType} role="radio" aria-checked={on} disabled={disabled} onClick={() => onBuildingType(x.buildingType)}
              className={cn('flex items-center gap-3 rounded-xl border bg-white p-3 text-left transition-all',
                on ? 'border-zinc-900 ring-4 ring-zinc-900/5' : 'border-zinc-200 hover:border-zinc-300')}>
              <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg', on ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-500')}><Icon className="size-4.5" /></span>
              <span className="text-sm font-medium">{x.label}</span>
            </button>
          );
        })}
      </div>
      {p && (
        <Card title="Default design assumptions" actions={<span className="text-[11px] text-zinc-400">not law · adjustable later</span>}>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-xs">
            {[
              ['Ground floor', `${p.groundFloorM} m`], ['Floor to floor', `${p.floorToFloorM} m`],
              ['Podium', `${p.podiumFloors} floors`], ['Tower plate', `${p.towerPlateM2.toLocaleString()} m²`],
              ['Usable share', `${Math.round(p.efficiency * 100)}%`], ['Unit size', p.unitM2 ? `${p.unitM2} m²` : '—'],
            ].map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-2 border-b border-zinc-100 pb-2">
                <dt className="text-zinc-500">{k}</dt><dd className="font-mono font-medium text-zinc-900">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}
      <Alert tone="warning" title="Early-stage estimate">
        The P.5 zone boundary is approximate and road widths are estimates until you confirm them. Results cover modelled checks only;
        this is not a permit or a legal determination.
      </Alert>
    </div>
  );
}
