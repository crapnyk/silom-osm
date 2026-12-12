// Screen layout and user input only. Every number shown comes from the API: site screens and design runs.
// Flow: pick an empty plot -> check its roads -> compare building options -> explain and adjust one.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BBox, Frontage, LonLat } from '@massing/contracts';
import { useCatalog } from './design/useCatalog';
import { useDesignRun } from './design/useDesignRun';
import { massingGeoJson, plotBounds } from './map/massing';
import { AssumptionsPanel } from './plot/AssumptionsPanel';
import { FrontageEditor, frontagesComplete } from './plot/FrontageEditor';
import { OptionDetail } from './results/OptionDetail';
import { OptionsPanel } from './results/OptionsPanel';
import { RulePanel } from './results/RulePanel';
import { TweakPanel, type Tweaks } from './results/TweakPanel';
import { ViewSwitch, type View3d } from './results/ViewSwitch';
import { SitePanel } from './sites/SitePanel';
import { sitesGeoJson } from './sites/sites-layer';
import { useSites } from './sites/useSites';
import { coverageGeoJson } from './sites/sites-layer';

const MapPanel = lazy(() => import('./map/MapPanel'));

type Mode = 'pick' | 'draw';
interface Plot { plot: LonLat[]; frontages: Frontage[] }

const NO_TWEAKS: Tweaks = { program: {} };
const TWEAK_SETTLE_MS = 400;

export default function App() {
  const catalog = useCatalog();
  const design = useDesignRun();
  const [mode, setMode] = useState<Mode>('pick');
  const [points, setPoints] = useState<LonLat[]>([]);
  const [frontages, setFrontages] = useState<Frontage[]>([]);
  const [siteId, setSiteId] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [mapError, setMapError] = useState('');
  const [buildingType, setBuildingType] = useState('');
  const [viewBounds, setViewBounds] = useState<BBox | null>(null);
  const [designed, setDesigned] = useState<Plot | null>(null); // the plot and roads of the current result
  const [tweaks, setTweaks] = useState<Tweaks>(NO_TWEAKS);
  const [optionId, setOptionId] = useState<string | null>(null); // null: the recommended option
  const [view3d, setView3d] = useState<View3d>('option');
  const tweakTimer = useRef<number | undefined>(undefined);

  const sites = useSites(viewBounds, buildingType, mode === 'pick');
  const siteList = useMemo(() => sites.list?.sites ?? [], [sites.list]);
  const siteFeatures = useMemo(() => sitesGeoJson(mode === 'pick' ? siteList : [], siteId), [mode, siteList, siteId]);

  const result = design.run?.result ?? null;
  const active = result ? result.schemes.find((s) => s.id === optionId) ?? result.schemes.find((s) => s.id === result.recommended) ?? result.schemes[0] ?? null : null;
  const massing = useMemo(() => massingGeoJson(result, view3d === 'option' && active ? active.id : 'envelope'), [result, view3d, active]);
  // where the camera goes: a new result's plot (once per plot, not per tweak) or the area the plots cover
  const [fitTo, setFitTo] = useState<BBox | null>(null);
  useEffect(() => { if (designed) setFitTo(plotBounds(designed.plot)); }, [designed]);
  const coverage = useMemo(() => coverageGeoJson(mode === 'pick' ? sites.list?.source.coverage ?? null : null), [mode, sites.list]);
  const entry = catalog.programs.find((p) => p.buildingType === buildingType);

  // default to the first building type the backend offers
  useEffect(() => {
    if (!buildingType && catalog.programs.length) setBuildingType(catalog.programs[0].buildingType);
  }, [catalog.programs, buildingType]);

  const { start, clear, setError } = design;
  const run = useCallback((target: Plot, t: Tweaks) => {
    void start({ ...target, buildingType, program: t.program, maxHeightM: t.maxHeightM });
  }, [start, buildingType]);

  /** A new plot: forget the old result, options and tweaks, then design it. */
  const designNew = useCallback((target: Plot) => {
    clear();
    setDesigned(target);
    setTweaks(NO_TWEAKS);
    setOptionId(null);
    setView3d('option');
    run(target, NO_TWEAKS);
  }, [clear, run]);

  // Picking a site fills in its outline and suggested frontages; the user confirms roads before the run.
  const selectSite = useCallback((id: string) => {
    if (sites.list?.validation.buildingContext !== 'checked') {
      setError('Candidate plots can only be selected after live building-footprint validation. Draw a plot and verify it instead.');
      return;
    }
    const site = siteList.find((s) => s.parcel.id === id);
    if (!site) return;
    setSiteId(id);
    setPoints(site.parcel.outline);
    setFrontages(site.parcel.frontages);
    if (site.screen.grade === 'not-buildable' || site.screen.grade === 'needs-review') {
      clear();
      setDesigned(null);
      setError(`${site.parcel.label} cannot be run yet: ${site.screen.reason}`);
      return;
    }
    clear();
    setDesigned(null);
    setTweaks(NO_TWEAKS);
    setOptionId(null);
    setError('');
  }, [siteList, sites.list, clear, setError]);

  const changeTweaks = (next: Tweaks) => {
    setTweaks(next);
    window.clearTimeout(tweakTimer.current);
    if (designed) tweakTimer.current = window.setTimeout(() => run(designed, next), TWEAK_SETTLE_MS);
  };

  const resetPlot = () => {
    setDrawing(false);
    setPoints([]);
    setFrontages([]);
    setSiteId(null);
    setDesigned(null);
    clear();
  };

  const switchMode = (next: Mode) => {
    resetPlot();
    setMode(next);
  };

  const finishPlot = () => {
    if (points.length < 3) {
      setError('Add at least three corners before finishing the plot.');
      return;
    }
    setDrawing(false);
    setError('');
  };

  const ready = catalog.programs.length > 0;
  const hasPlot = points.length >= 3 && !drawing;
  const canRun = ready && !design.running && hasPlot && frontagesComplete(frontages);
  const contextOn = catalog.health?.configured === true;
  const addPoint = useCallback((p: LonLat) => { setPoints((c) => [...c, p]); clear(); }, [clear]);
  const activeRegime = result && active ? result.regimes.find((r) => r.id === active.regime) : undefined;
  const journeyStep = result ? (Object.keys(tweaks.program).length > 0 || tweaks.maxHeightM !== undefined ? 5 : 4)
    : hasPlot ? 3
      : 2;
  const journey = [
    { n: 1, label: 'Use' },
    { n: 2, label: 'Choose plot' },
    { n: 3, label: 'Roads' },
    { n: 4, label: 'Compare' },
    { n: 5, label: 'Adjust' },
  ];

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
          <nav className="journey" aria-label="Feasibility journey">
            {journey.map((step) => (
              <div key={step.n} className={step.n === journeyStep ? 'journey-step active' : step.n < journeyStep ? 'journey-step complete' : 'journey-step'}>
                <span>{step.n}</span>
                <small>{step.label}</small>
              </div>
            ))}
          </nav>

          <section className="notice">
            <strong>Early-stage estimate only</strong>
            <p>
              The P.5 boundary is approximate. Road widths are estimates until you confirm them,
              and results cover modelled checks only. This is not a permit or a legal determination.
            </p>
          </section>

          <section className="control-section">
            <div className="section-heading">
              <span className="step-number">1</span>
              <div><h2>Choose a building use</h2><p>This sets the default floor, unit and massing assumptions.</p></div>
            </div>
            <label className="field">
              <span>Building use</span>
              <select value={buildingType} disabled={design.running || !ready}
                onChange={(e) => { setBuildingType(e.target.value); clear(); setDesigned(null); }}>
                {catalog.programs.map((p) => <option key={p.buildingType} value={p.buildingType}>{p.label}</option>)}
              </select>
            </label>
            <AssumptionsPanel entry={entry} />
          </section>

          {mode === 'pick' ? (
            <section className="control-section">
              <div className="section-heading">
                <span className="step-number">1</span>
                <div><h2>Pick an empty plot</h2><p>Empty plots in the map view with road access, graded against the rules. Green allows a high-rise.</p></div>
              </div>
              <SitePanel list={sites.list} loading={sites.loading} selectedId={siteId} onSelect={selectSite} onShowArea={(b) => setFitTo([...b])} />
              {sites.error && <p className="error-message">{sites.error}</p>}
              <button className="button quiet link-button" onClick={() => switchMode('draw')}>Draw your own plot instead</button>
            </section>
          ) : (
            <section className="control-section">
              <div className="section-heading">
                <span className="step-number">1</span>
                <div><h2>Draw the plot</h2><p>Click the map corners in order.</p></div>
              </div>
              <div className="button-row">
                <button className="button primary" disabled={design.running} onClick={() => { setDrawing(true); clear(); }}>
                  {drawing ? 'Drawing… click map' : 'Start drawing'}
                </button>
                <button className="button" onClick={finishPlot} disabled={!drawing || design.running}>Finish</button>
                <button className="button quiet" onClick={resetPlot} disabled={design.running}>Clear</button>
              </div>
              <p className="input-hint">{points.length} corner{points.length === 1 ? '' : 's'} · {drawing ? 'click the map to add corners' : 'not drawing'}</p>
              <button className="button quiet link-button" onClick={() => switchMode('pick')}>Back to empty plots</button>
            </section>
          )}

          {hasPlot && (
            <section className="control-section">
              <div className="section-heading">
                <span className="step-number">2</span>
                <div><h2>Check the road frontages</h2><p>Road width and access decide what may be built. Confirm each width.</p></div>
              </div>
              <FrontageEditor frontages={frontages} edgeCount={points.length} disabled={design.running}
                onChange={(next) => { setFrontages(next); clear(); setDesigned(null); }} />
              <button className="button run-button" onClick={() => designNew({ plot: points, frontages })} disabled={!canRun}>
                {design.running ? 'Calculating…' : 'Show building options'}
              </button>
            </section>
          )}

          {catalog.error && <p className="error-message">{catalog.error}</p>}
          {design.error && <p className="error-message">{design.error}</p>}
          {mapError && <p className="error-message">{mapError}</p>}

          {result && designed && (
            <OptionsPanel result={result} plot={designed.plot} frontages={designed.frontages} activeId={active?.id ?? null}
              onSelect={(id) => { setOptionId(id); setView3d('option'); }} />
          )}
          {result && designed && active && (
            <TweakPanel entry={entry} program={result.program} tweaks={tweaks} disabled={false}
              ruleHeightM={activeRegime?.heightCapM ?? activeRegime?.envelopeHeightM ?? active.heightM}
              minHeightM={result.program.groundFloorM + result.program.floorToFloorM}
              onChange={changeTweaks} />
          )}
          {design.running && result && <p className="input-hint">Updating options…</p>}
          {result && designed && active && <OptionDetail result={result} scheme={active} plot={designed.plot} frontages={designed.frontages} />}
          {result && <RulePanel result={result} />}
        </aside>

        <section className="map-panel">
          {!hasPlot && (
            <div className="map-guide" role="status">
              <strong>{mode === 'pick' ? 'Start with a plot' : 'Draw a plot'}</strong>
              <span>{mode === 'pick'
                ? 'Choose a graded empty plot, then confirm its road edges.'
                : 'Click the map to place each corner, then confirm the road edges.'}</span>
            </div>
          )}
          {hasPlot && !result && (
            <div className="map-guide compact">
              <strong>Plot ready</strong>
              <span>Confirm the road widths in the panel, then show building options.</span>
            </div>
          )}
          <div className="map-label">
            <span>3D CONTEXT</span>
            <span>{contextOn ? 'Indicative context, not a survey' : 'Basemap only · 3D context needs Supabase'}</span>
          </div>
          {result && <ViewSwitch result={result} optionId={active?.id ?? null} view={view3d} onChange={setView3d} />}
          <Suspense fallback={<div className="map-loading">Loading map…</div>}>
            <MapPanel points={points} massing={massing} sites={siteFeatures} coverage={coverage} fitTo={fitTo} drawing={drawing} contextEnabled={contextOn}
              onAddPoint={addPoint} onSelectSite={selectSite} onViewChange={setViewBounds} onMapError={setMapError} />
          </Suspense>
        </section>
      </div>
    </main>
  );
}
