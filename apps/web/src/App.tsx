// Screen layout, journey state and user input only. Every number shown comes from the API: site
// screens and design runs. Journey: brief -> plot -> roads -> options -> details, one step at a time.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BBox, Frontage, LonLat } from '@massing/contracts';
import type { FeatureCollection } from 'geojson';
import { useCatalog } from './design/useCatalog';
import { useDesignRun } from './design/useDesignRun';
import { useFootprintDraft } from './design/useFootprintDraft';
import { footprintGeoJson } from './map/footprint-layer';
import { MassingLegend, PlotLegend } from './map/MapOverlays';
import { massingScene, plotBounds } from './map/massing';
import { frontagesComplete } from './plot/FrontageEditor';
import { OptionDetail } from './results/OptionDetail';
import { OptionsPanel } from './results/OptionsPanel';
import { FootprintCard } from './results/FootprintCard';
import type { Tweaks } from './results/TweakPanel';
import { applySiteFilter, DEFAULT_FILTER, type SiteFilter } from './sites/site-filter';
import { coverageGeoJson, sitesGeoJson } from './sites/sites-layer';
import { useSites } from './sites/useSites';
import { BriefStep } from './steps/BriefStep';
import { PlotStep, type PlotMode } from './steps/PlotStep';
import { RoadsStep } from './steps/RoadsStep';
import { ArrowLeft, ArrowRight, Box, Layers3, MapPin, PenTool, Sparkles } from 'lucide-react';
import { Alert, Button, cn, EmptyState, Spinner, Stepper } from './ui';
import { STEPS, stepItems, furthestStep, type StepId } from './wizard/steps';

const MapPanel = lazy(() => import('./map/MapPanel'));

interface Plot { plot: LonLat[]; frontages: Frontage[] }

const NO_TWEAKS: Tweaks = { program: {} };
const NO_FEATURES: FeatureCollection = { type: 'FeatureCollection', features: [] }; // the map while a footprint is drawn
const TWEAK_SETTLE_MS = 400;
const STEP_INTRO: Record<StepId, { title: string; text: string }> = {
  1: { title: 'What do you want to build?', text: 'The building use sets floor heights, unit sizes and massing defaults.' },
  2: { title: 'Choose a plot', text: 'Plots in view are graded against the zoning rules. Hover one on the map to see what it allows.' },
  3: { title: 'Confirm the roads', text: 'Road width and access decide which height class and how much floor area the rules allow.' },
  4: { title: 'Compare what you can build', text: 'Every option below is generated within the rules. Set your own height limit and pick one.' },
  5: { title: 'Option details', text: 'Figures, the full checklist and the rules behind them.' },
};

export default function App() {
  const catalog = useCatalog();
  const design = useDesignRun();
  const [step, setStep] = useState<StepId>(1);
  const [mode, setMode] = useState<PlotMode>('pick');
  const [points, setPoints] = useState<LonLat[]>([]);
  const [frontages, setFrontages] = useState<Frontage[]>([]);
  const [siteId, setSiteId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [filter, setFilter] = useState<SiteFilter>(DEFAULT_FILTER);
  const [drawing, setDrawing] = useState(false);
  const [drawTarget, setDrawTarget] = useState<'plot' | 'footprint'>('plot'); // what map clicks add corners to
  const footprint = useFootprintDraft();
  const focusFootprint = useRef(false); // select the footprint option once the run that tests it returns
  const [mapError, setMapError] = useState('');
  const [buildingType, setBuildingType] = useState('');
  const [viewBounds, setViewBounds] = useState<BBox | null>(null);
  const [designed, setDesigned] = useState<Plot | null>(null); // the plot and roads of the current result
  const [tweaks, setTweaks] = useState<Tweaks>(NO_TWEAKS);
  const [optionId, setOptionId] = useState<string | null>(null); // null: the recommended option
  const [showEnvelope, setShowEnvelope] = useState(true);
  const [ruleHeightM, setRuleHeightM] = useState(0); // tallest the rules allow on this plot, before the builder's own cap
  const [fitTo, setFitTo] = useState<BBox | null>(null); // where the camera flies
  const tweakTimer = useRef<number | undefined>(undefined);

  const choosing = step <= 2 && mode === 'pick';
  const sites = useSites(viewBounds, buildingType, choosing);
  const siteList = useMemo(() => sites.list?.sites ?? [], [sites.list]);
  const shownSites = useMemo(() => applySiteFilter(siteList, filter), [siteList, filter]);
  const site = siteList.find((s) => s.parcel.id === siteId) ?? null;
  // while choosing, the filtered plots; afterwards only the chosen one stays on the map
  const mapSites = useMemo(() => sitesGeoJson(choosing ? shownSites : site ? [site] : [], siteId), [choosing, shownSites, site, siteId]);
  const coverage = useMemo(() => coverageGeoJson(choosing ? sites.list?.source.coverage ?? null : null), [choosing, sites.list]);

  const result = design.run?.result ?? null;
  const active = result ? result.schemes.find((s) => s.id === optionId) ?? result.schemes.find((s) => s.id === result.recommended) ?? result.schemes[0] ?? null : null;
  const massing = useMemo(() => massingScene(result, active?.id ?? null, showEnvelope), [result, active, showEnvelope]);

  // after testing a footprint, show it
  useEffect(() => {
    if (!result || !focusFootprint.current) return;
    // the as-drawn option giving the most floor area, one within the rules first
    const mine = result.schemes.filter((s) => s.generator.id === 'custom-as-drawn' && s.floors.length)
      .sort((a, b) => Number(b.pass) - Number(a.pass) || b.gfaM2 - a.gfaM2)[0];
    if (mine) { setOptionId(mine.id); focusFootprint.current = false; }
  }, [result]);

  // default to the first building type the backend offers
  useEffect(() => {
    if (!buildingType && catalog.programs.length) setBuildingType(catalog.programs[0].buildingType);
  }, [catalog.programs, buildingType]);

  // remember what the rules allow before any cap of the builder's own, so the height slider keeps its range
  useEffect(() => {
    if (!result || tweaks.maxHeightM !== undefined) return;
    const heights = result.regimes.filter((r) => r.eligible).map((r) => r.heightCapM ?? r.envelopeHeightM);
    setRuleHeightM(heights.length ? Math.max(...heights) : 0);
  }, [result, tweaks.maxHeightM]);

  const { start, clear, setError } = design;
  const run = useCallback((target: Plot, t: Tweaks) => {
    void start({ ...target, buildingType, program: t.program, maxHeightM: t.maxHeightM, footprint: t.footprint });
  }, [start, buildingType]);

  const forgetResult = useCallback(() => { clear(); setDesigned(null); setTweaks(NO_TWEAKS); setOptionId(null); }, [clear]);

  const generate = () => {
    const target = { plot: points, frontages };
    forgetResult();
    setDesigned(target);
    run(target, NO_TWEAKS);
    setFitTo(plotBounds(points));
    setStep(4);
  };

  // Picking a site fills in its outline and suggested frontages, flies to it and moves on to the roads.
  const selectSite = useCallback((id: string) => {
    if (sites.list?.validation.buildingContext !== 'checked') {
      setError('Plots can only be selected after live building-footprint validation. Draw a plot instead.');
      return;
    }
    const picked = siteList.find((s) => s.parcel.id === id);
    if (!picked) return;
    forgetResult();
    setSiteId(id);
    setPoints(picked.parcel.outline);
    setFrontages(picked.parcel.frontages);
    setFitTo(plotBounds(picked.parcel.outline));
    if (picked.screen.grade === 'not-buildable' || picked.screen.grade === 'needs-review') {
      setError(`${picked.parcel.label} cannot be designed: ${picked.screen.reason}`);
      return;
    }
    setError('');
    setStep(3);
  }, [siteList, sites.list, forgetResult, setError]);

  const changeTweaks = (next: Tweaks) => {
    setTweaks(next);
    window.clearTimeout(tweakTimer.current);
    if (designed) tweakTimer.current = window.setTimeout(() => run(designed, next), TWEAK_SETTLE_MS);
  };

  const resetPlot = () => { setDrawing(false); setDrawTarget('plot'); footprint.load([]); setPoints([]); setFrontages([]); setSiteId(null); forgetResult(); };

  const ready = catalog.programs.length > 0;
  const drawingPlot = drawing && drawTarget === 'plot', drawingFootprint = drawing && drawTarget === 'footprint';
  const hasPlot = points.length >= 3 && !drawingPlot;
  const plotBuildable = !site || site.screen.grade === 'high-rise' || site.screen.grade === 'low-rise';
  const progress = { briefReady: ready && !!buildingType, plotReady: hasPlot && plotBuildable, hasResult: !!result && !!designed, hasOption: !!active };
  const furthest = furthestStep(progress);
  const canGenerate = progress.plotReady && frontages.length > 0 && frontagesComplete(frontages) && !design.running;
  const contextOn = catalog.health?.configured === true;
  const addPoint = useCallback((p: LonLat) => {
    if (drawTarget === 'footprint') { footprint.addClick(p); return; }
    setPoints((c) => [...c, p]); clear();
  }, [clear, drawTarget, footprint]);
  const stopFootprint = () => { setDrawing(false); setDrawTarget('plot'); };
  // the footprint as the engine built it (while drawing, and once tested), with the clicks of the shape in progress
  const showFootprint = drawingFootprint || (step >= 4 && !!tweaks.footprint);
  const footprintOnMap = useMemo(() => footprintGeoJson(showFootprint ? footprint.preview?.polys ?? [] : [], drawingFootprint ? footprint.clicks : [], footprint.tool === 'polygon'),
    [showFootprint, drawingFootprint, footprint.preview, footprint.clicks, footprint.tool]);
  const goTo = (s: StepId) => { if (s <= furthest) setStep(s); };

  const footer: Record<StepId, { next?: { label: string; onClick: () => void; disabled: boolean } }> = {
    1: { next: { label: 'Choose a plot', onClick: () => setStep(2), disabled: !progress.briefReady } },
    2: { next: { label: 'Confirm roads', onClick: () => setStep(3), disabled: !progress.plotReady } },
    3: { next: { label: design.running ? 'Generating…' : 'Generate options', onClick: generate, disabled: !canGenerate } },
    4: { next: { label: 'View details', onClick: () => setStep(5), disabled: !active } },
    5: {},
  };
  const intro = STEP_INTRO[step];
  const errors = [catalog.error, design.error, mapError].filter(Boolean);

  return (
    <main className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center justify-between bg-ink px-5 text-white">
        <div className="flex items-center gap-3">
          <span className="grid size-8 place-items-center rounded-lg bg-brand-600 text-white"><Box className="size-4" strokeWidth={2.5} /></span>
          <div className="flex items-baseline gap-3">
            <div className="text-[17px] font-extrabold tracking-[-0.04em]">Plot feasibility</div>
            <div className="eyebrow hidden text-[10px] text-zinc-400 sm:block">Silom · Bangkok · Zone P.5</div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {site && step > 2 && (
            <span className="hidden items-center gap-1.5 rounded-full bg-white/10 py-1 pl-2 pr-3 text-xs font-semibold text-white md:inline-flex">
              <MapPin className="size-3.5 text-brand-500" />{site.parcel.label}
            </span>
          )}
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 px-3 py-1 text-xs font-medium text-zinc-300">
            <span className={cn('size-1.5 rounded-full', ready ? 'bg-emerald-500 shadow-[0_0_0_3px] shadow-emerald-500/20' : 'bg-amber-500')} />
            {ready ? 'Engine connected' : catalog.error ? 'Engine unavailable' : 'Connecting…'}
          </span>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[440px_minmax(0,1fr)]">
        <aside className="z-10 order-2 flex min-h-0 flex-col border-r border-zinc-900/10 bg-paper md:order-1">
          <div className="shrink-0 border-b border-zinc-900/10 bg-white px-5 pb-5 pt-4">
            <Stepper steps={stepItems(step, progress)} onSelect={(s) => goTo(s as StepId)} />
            <div className="mt-5 animate-in" key={step}>
              <div className="eyebrow text-brand-600">Step {step} / {STEPS.length}</div>
              <h2 className="display mt-2 text-[34px]">{intro.title}</h2>
              <p className="mt-2.5 text-[13.5px] leading-relaxed text-zinc-600">{intro.text}</p>
            </div>
          </div>

          <div className="scroll-quiet grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-3 overflow-y-auto overflow-x-hidden px-5 py-5">
            <div className="min-w-0 animate-in" key={step}>
              {step === 1 && <BriefStep programs={catalog.programs} buildingType={buildingType} disabled={!ready}
                onBuildingType={(t) => { setBuildingType(t); forgetResult(); }} />}

              {step === 2 && (
                <PlotStep mode={mode} onMode={(m) => { resetPlot(); setMode(m); setDrawing(m === 'draw'); }}
                  list={sites.list} shown={shownSites} filter={filter} loading={sites.loading} error={sites.error || (design.error && !result ? design.error : '')}
                  selectedId={siteId} onFilter={setFilter} onSelect={selectSite} onHover={setHoverId} onShowArea={(b) => setFitTo([...b])}
                  corners={points.length} drawing={drawing} onStartDrawing={() => { setDrawing(true); clear(); }}
                  onFinishDrawing={() => { setDrawing(false); setStep(3); }} onClear={resetPlot} />
              )}

              {step === 3 && <RoadsStep site={site} corners={points.length} frontages={frontages} disabled={design.running}
                onChange={(next) => { setFrontages(next); forgetResult(); }} />}

              {step === 4 && result && designed && (
                <div className="mb-4">
                  <FootprintCard result={result} draft={footprint} drawing={drawingFootprint} hasFootprint={!!tweaks.footprint} running={design.running}
                    onStart={() => { footprint.load(tweaks.footprint ?? []); setDrawTarget('footprint'); setDrawing(true); }}
                    onFinish={() => { stopFootprint(); focusFootprint.current = true; changeTweaks({ ...tweaks, footprint: footprint.shapes }); }}
                    onCancel={() => { stopFootprint(); footprint.load(tweaks.footprint ?? []); }}
                    onRemove={() => { footprint.load([]); changeTweaks({ ...tweaks, footprint: undefined }); }} />
                </div>
              )}
              {step === 4 && (result && designed ? (
                <OptionsPanel result={result} plot={designed.plot} frontages={designed.frontages} activeId={active?.id ?? null} running={design.running}
                  heightLimitM={tweaks.maxHeightM} ruleHeightM={ruleHeightM || (active?.heightM ?? 0)}
                  minHeightM={result.program.groundFloorM + result.program.floorToFloorM}
                  onHeightLimit={(m) => changeTweaks({ ...tweaks, maxHeightM: m })}
                  onSelect={(id) => setOptionId(id)} />
              ) : design.running ? <div className="grid place-items-center py-16"><Spinner label="Generating options within the rules…" /></div>
                : <EmptyState title="No options yet" action={<Button variant="primary" size="sm" onClick={() => setStep(3)}>Back to roads</Button>}>Confirm the roads and generate options.</EmptyState>)}

              {step === 5 && result && designed && active && (
                <OptionDetail request={design.run!.request} result={result} scheme={active} plot={designed.plot} frontages={designed.frontages}
                  entry={catalog.programs.find((p) => p.buildingType === buildingType)} tweaks={tweaks} onTweaks={changeTweaks} />
              )}
            </div>
            {errors.map((e) => <Alert key={e} tone="danger">{e}</Alert>)}
          </div>

          <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-zinc-900/10 bg-white px-5 py-3">
            <Button variant="ghost" disabled={step === 1} onClick={() => setStep((step - 1) as StepId)}><ArrowLeft />Back</Button>
            {footer[step].next && (
              <Button variant="accent" size="lg" disabled={footer[step].next!.disabled} onClick={footer[step].next!.onClick}>
                {step === 3 && !design.running && <Sparkles />}{footer[step].next!.label}<ArrowRight />
              </Button>
            )}
          </footer>
        </aside>

        <section className="relative order-1 min-h-[50vh] min-w-0 bg-zinc-200 md:order-2 md:min-h-0">
          <div className="absolute left-3 top-3 z-10 inline-flex items-center gap-2 rounded-lg border border-zinc-200/80 bg-white/90 px-2.5 py-1.5 text-[11px] shadow-[var(--shadow-float)] backdrop-blur-md">
            <Layers3 className="size-3.5 text-zinc-500" /><span className="font-semibold text-zinc-800">3D context</span>
            <span className="text-zinc-500">{contextOn ? 'Indicative, not a survey' : 'Basemap only · needs Supabase'}</span>
          </div>
          {choosing && <PlotLegend />}
          {result && step >= 4 && <MassingLegend result={result} scheme={active} showEnvelope={showEnvelope} onToggleEnvelope={setShowEnvelope} />}
          {drawing && (
            <div className="absolute bottom-8 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-2 rounded-full bg-zinc-900 px-4 py-2 text-xs font-medium text-white shadow-[var(--shadow-float)] animate-in">
              <PenTool className="size-3.5" />{drawingFootprint ? 'Click the map to place the footprint shape' : <>Click the map to add corners · <span className="font-mono">{points.length}</span> placed</>}
            </div>
          )}
          <Suspense fallback={<div className="absolute inset-0 grid place-items-center"><Spinner label="Loading map…" /></div>}>
            <MapPanel points={points} footprint={footprintOnMap} massing={drawingFootprint ? NO_FEATURES : massing} sites={mapSites} coverage={coverage} hoverId={hoverId} showCorners={drawingPlot || step === 3} focus={step >= 3}
              fitTo={fitTo} drawing={drawing} contextEnabled={contextOn}
              onAddPoint={addPoint} onSelectSite={selectSite} onViewChange={setViewBounds} onMapError={setMapError} />
          </Suspense>
        </section>
      </div>
    </main>
  );
}
