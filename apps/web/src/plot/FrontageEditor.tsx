// The roads the plot faces. Suggested frontages arrive with an estimated width and say so;
// editing a width marks it as the user's own figure.
import type { Frontage } from '@massing/contracts';

const SOURCE_NOTE: Record<Frontage['widthSource'], string> = {
  user: 'Your figure',
  'osm-tag': 'From the OSM width tag. Confirm the legal width',
  'lanes-estimate': 'Estimated from the lane count. Confirm the legal width',
  'class-default': 'Assumed from the road type. Confirm the legal width',
};

interface FrontageEditorProps {
  frontages: Frontage[];
  edgeCount: number;
  disabled: boolean;
  onChange: (frontages: Frontage[]) => void;
}

const parseEdges = (text: string, edgeCount: number) =>
  [...new Set(text.split(/[\s,]+/).filter(Boolean).map(Number))].filter((e) => Number.isInteger(e) && e >= 0 && e < edgeCount);

export function FrontageEditor({ frontages, edgeCount, disabled, onChange }: FrontageEditorProps) {
  const update = (i: number, patch: Partial<Frontage>) => onChange(frontages.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const used = new Set(frontages.flatMap((f) => f.edges));
  const free = Array.from({ length: edgeCount }, (_, e) => e).find((e) => !used.has(e));

  return (
    <div className="frontage-list">
      {frontages.length === 0 && <p className="input-hint">No road frontage yet. A plot needs at least one road to be buildable.</p>}
      {frontages.map((f, i) => (
        <div className="frontage-card" key={`${i}:${f.edges.join(",")}`}>
          <div className="scheme-heading">
            <h3>{f.roadName || 'Unnamed road'}</h3>
            <button className="button quiet" disabled={disabled} onClick={() => onChange(frontages.filter((_, j) => j !== i))}>Remove</button>
          </div>
          <div className="field-grid">
            <label className="field">
              <span>Plot edges</span>
              <input defaultValue={f.edges.join(', ')} disabled={disabled}
                onBlur={(e) => { const edges = parseEdges(e.target.value, edgeCount); if (edges.length) update(i, { edges }); e.target.value = (edges.length ? edges : f.edges).join(', '); }} />
            </label>
            <label className="field">
              <span>Road width (m)</span>
              <input type="number" min="0" step="0.5" value={Number.isFinite(f.widthM) ? f.widthM : ''} disabled={disabled}
                onChange={(e) => update(i, { widthM: e.target.value === '' ? NaN : Number(e.target.value), widthSource: 'user' })} />
            </label>
          </div>
          <p className={f.widthSource === 'user' ? 'input-hint' : 'input-hint estimate'}>{SOURCE_NOTE[f.widthSource]}</p>
          <label className="checkbox-field">
            <input type="checkbox" checked={f.connectsToMainRoad} disabled={disabled}
              onChange={(e) => update(i, { connectsToMainRoad: e.target.checked })} />
            <span>Connects to a main road</span>
          </label>
        </div>
      ))}
      <button className="button" disabled={disabled || free === undefined}
        onClick={() => onChange([...frontages, { edges: [free!], widthM: NaN, widthSource: 'user', connectsToMainRoad: false }])}>
        Add a road edge
      </button>
      <p className="input-hint">Edge numbers start at the labelled corner: edge 0 runs from corner 0 to corner 1.</p>
    </div>
  );
}

/** True when every frontage has edges and a positive width. */
export const frontagesComplete = (frontages: Frontage[]) => frontages.every((f) => f.edges.length > 0 && f.widthM > 0);
