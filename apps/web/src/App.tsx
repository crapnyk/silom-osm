// Screen layout and user input only. Every number shown comes from the API's design run.
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import type { Frontage, LonLat } from '@massing/contracts';
import { useCatalog } from './design/useCatalog';
import { useDesignRun } from './design/useDesignRun';
import { massingGeoJson, plotBounds, type MassingView } from './map/massing';
import { AssumptionsPanel } from './plot/AssumptionsPanel';
import { ResultPanel } from './results/ResultPanel';
import { RulePanel } from './results/RulePanel';
import { ViewSwitch } from './results/ViewSwitch';

const MapPanel = lazy(() => import('./map/MapPanel'));

export default function App() {
  const catalog = useCatalog();
  const design = useDesignRun();
  const [points, setPoints] = useState<LonLat[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [mapError, setMapError] = useState('');
  const [buildingType, setBuildingType] = useState('');
  const [frontageEdge, setFrontageEdge] = useState(0);
  const [roadWidth, setRoadWidth] = useState<number | null>(null);
  const [connectsToMainRoad, setConnectsToMainRoad] = useState(false);
  const [view, setView] = useState<MassingView>('envelope');

  const result = design.run?.result ?? null;
  const massing = useMemo(() => massingGeoJson(result, view), [result, view]);
  // frame the camera once per new result, not on every view switch
  const fitTo = useMemo(() => (design.run ? plotBounds(design.run.request.plot) : null), [design.run]);

  // default to the first building type the backend offers
  useEffect(() => {
    if (!buildingType && catalog.programs.length) setBuildingType(catalog.programs[0].buildingType);
  }, [catalog.programs, buildingType]);

  const changed = () => design.clear();

  const addPoint = (point: LonLat) => {
    setPoints((current) => [...current, point]);
    changed();
  };

  const finishPlot = () => {
    if (points.length < 3) {
      design.setError('Add at least three corners before finishing the plot.');
      return;
    }
    setDrawing(false);
    design.setError('');
  };

  const clearPlot = () => {
    setDrawing(false);
    setPoints([]);
    changed();
  };

  const runFeasibility = () => {
    if (roadWidth === null) return;
    const frontages: Frontage[] = [{ edges: [frontageEdge], widthM: roadWidth, widthSource: 'user', connectsToMainRoad }];
    setView('envelope');
    void design.start({ plot: points, frontages, buildingType });
  };

  const ready = catalog.programs.length > 0;
  const canRun = ready && !design.running && !drawing && points.length >= 3 && roadWidth !== null && roadWidth > 0;
  const contextOn = catalog.health?.configured === true;

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">SILOM · BANGKOK</p>
          <h1>Plot feasibility</h1>
        </div>
        <div className="connection-state">
          <span className={ready ? 'status-dot ready' : 'status-dot'} />
          {ready ? 'Engine connected' : catalog.error ? 'Engine unavailable' : 'Connecting to engine'}
        </div>
      </header>

      <div className="workspace">
        <aside className="panel">
          <section className="notice">
            <strong>Early-stage estimate only</strong>
            <p>
              P.5 boundary is approximate. Road width is your input, and this result covers
              modeled checks only—not a permit or legal determination.
            </p>
          </section>

          <section className="control-section">
            <div className="section-heading">
              <span className="step-number">1</span>
              <div><h2>Draw the plot</h2><p>Click map corners in order.</p></div>
            </div>
            <div className="button-row">
              <button className="button primary" disabled={design.running} onClick={() => { setDrawing(true); changed(); }}>
                {drawing ? 'Drawing… click map' : 'Start drawing'}
              </button>
              <button className="button" onClick={finishPlot} disabled={!drawing || design.running}>Finish</button>
              <button className="button quiet" onClick={clearPlot} disabled={design.running}>Clear</button>
            </div>
            <p className="input-hint">{points.length} corner{points.length === 1 ? '' : 's'} · {drawing ? 'click map to add corners' : 'not drawing'}</p>
          </section>

          <section className="control-section">
            <div className="section-heading">
              <span className="step-number">2</span>
              <div><h2>Confirm assumptions</h2><p>Only enter a frontage you have checked.</p></div>
            </div>
            <label className="field">
              <span>Building use</span>
              <select value={buildingType} disabled={design.running || !ready} onChange={(e) => { setBuildingType(e.target.value); changed(); }}>
                {catalog.programs.map((p) => <option key={p.buildingType} value={p.buildingType}>{p.label}</option>)}
              </select>
            </label>
            <AssumptionsPanel entry={catalog.programs.find((p) => p.buildingType === buildingType)} />
            <div className="field-grid">
              <label className="field">
                <span>Frontage edge index</span>
                <input type="number" min="0" max={Math.max(points.length - 1, 0)} value={frontageEdge} disabled={design.running}
                  onChange={(e) => { setFrontageEdge(Number(e.target.value)); changed(); }} />
              </label>
              <label className="field">
                <span>Confirmed legal road width (m)</span>
                <input type="number" min="0" step="0.5" value={roadWidth ?? ''} disabled={design.running}
                  onChange={(e) => { setRoadWidth(e.target.value === '' ? null : Number(e.target.value)); changed(); }} />
              </label>
            </div>
            <label className="checkbox-field">
              <input type="checkbox" checked={connectsToMainRoad} disabled={design.running}
                onChange={(e) => { setConnectsToMainRoad(e.target.checked); changed(); }} />
              <span>Road connection to a main road confirmed</span>
            </label>
            <p className="input-hint">Vertex labels identify edge starts: edge 0 runs from vertex 0 to 1. Unchecked means unconfirmed, not proof of no connection. Confirm legal road-reserve width; OSM lane width is not a substitute.</p>
          </section>

          <button className="button run-button" onClick={runFeasibility} disabled={!canRun}>
            {design.running ? 'Calculating…' : 'Run feasibility'}
          </button>
          {catalog.error && <p className="error-message">{catalog.error}</p>}
          {design.error && <p className="error-message">{design.error}</p>}
          {mapError && <p className="error-message">{mapError}</p>}

          {design.run && <ResultPanel run={design.run} />}
          {result && <RulePanel result={result} />}
        </aside>

        <section className="map-panel">
          <div className="map-label">
            <span>3D CONTEXT</span>
            <span>{contextOn ? 'Indicative context, not a survey' : 'Basemap only · 3D context needs Supabase'}</span>
          </div>
          {result && <ViewSwitch result={result} view={view} onChange={setView} />}
          <Suspense fallback={<div className="map-loading">Loading map…</div>}>
            <MapPanel points={points} massing={massing} fitTo={fitTo} drawing={drawing} contextEnabled={contextOn}
              onAddPoint={addPoint} onMapError={setMapError} />
          </Suspense>
        </section>
      </div>
    </main>
  );
}
