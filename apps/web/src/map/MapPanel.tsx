// The 3D map: basemap, live building context, graded candidate plots, the user's plot and the engine's
// massing. Rendering only. The map is created once; every later change updates a source or a paint
// property, so selection and hover never rebuild the scene.
import { useEffect, useRef } from 'react';
import maplibregl, { GeoJSONSource, type ExpressionSpecification, type MapGeoJSONFeature, type StyleSpecification } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { api } from '../api/client';

type LonLat = [number, number];
export type ViewBounds = [number, number, number, number]; // west, south, east, north

const CONTEXT_MIN_ZOOM = 14, CONTEXT_MAX_ZOOM = 16;
/** Context building opacity: see-through while browsing, fainter once a plot is in focus. */
const CONTEXT_OPACITY = { browse: 0.55, focus: 0.22 };
const CONTEXT_RETRY_BASE_MS = 2000; // first refetch of failed 3D context tiles; doubles per failure
const CONTEXT_RETRY_MAX_MS = 30000;
const FLY = { padding: 110, maxZoom: 17.3, pitch: 58, duration: 1100, essential: true } as const;
// OSM standard tiles, muted in the layer paint below so plots and massing carry the colour. A keyed light basemap
// (e.g. CARTO Positron or MapTiler) can be set with VITE_BASE_TILE_URL and VITE_BASE_TILE_ATTRIBUTION.
const BASE_TILE_URL: string = import.meta.env.VITE_BASE_TILE_URL ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const BASE_ATTRIBUTION: string = import.meta.env.VITE_BASE_TILE_ATTRIBUTION ?? '&copy; OpenStreetMap contributors';

function plotGeoJson(points: LonLat[]): FeatureCollection {
  const features: FeatureCollection['features'] = [];
  if (points.length === 2) features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points } });
  else if (points.length >= 3) features.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...points, points[0]]] } });
  return { type: 'FeatureCollection', features };
}

const escapeHtml = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function hoverCard(p: Record<string, unknown>): string {
  return `<div class="map-card"><strong>${escapeHtml(p.label)}</strong>`
    + `<span class="map-card-grade" style="color:${escapeHtml(p.color)}">● ${escapeHtml(p.gradeLabel)}${p.unverified ? ' · unverified' : ''}</span>`
    + `<span>${escapeHtml(p.floorArea)}</span><span>${escapeHtml(p.plotArea)}</span><em>Click to select</em></div>`;
}

interface MapPanelProps {
  points: LonLat[];
  footprint: FeatureCollection; // the designer's own footprint shapes and clicks, from footprint-layer.ts
  massing: FeatureCollection; // envelope bands and scheme floors, from massing.ts
  sites: FeatureCollection; // screened parcels, from sites-layer.ts
  coverage: FeatureCollection; // outline of the area the parcel source covers
  hoverId: string | null; // a plot hovered in the list
  showCorners: boolean; // numbered corners, for drawing and naming road edges
  focus: boolean; // a plot is chosen: fade the context
  fitTo: ViewBounds | null; // fly the camera here when it changes
  drawing: boolean;
  contextEnabled: boolean;
  onAddPoint: (point: LonLat) => void;
  onSelectSite: (id: string) => void;
  onViewChange: (bounds: ViewBounds) => void;
  onMapError: (message: string) => void;
}

export default function MapPanel(props: MapPanelProps) {
  const { points, massing, sites, coverage, hoverId, showCorners, focus, fitTo, drawing, contextEnabled, onMapError } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const latest = useRef(props); // the newest props, for map event handlers bound once
  latest.current = props;
  const hovered = useRef<number | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);

  const setHover = (fid: number | null) => {
    const map = mapRef.current;
    if (!map || !map.getSource('sites') || hovered.current === fid) return;
    if (hovered.current !== null) map.setFeatureState({ source: 'sites', id: hovered.current }, { hover: false });
    if (fid !== null) map.setFeatureState({ source: 'sites', id: fid }, { hover: true });
    hovered.current = fid;
  };

  const setSource = (id: string, data: FeatureCollection) => {
    const source = mapRef.current?.getSource(id);
    if (source instanceof GeoJSONSource) source.setData(data);
  };

  useEffect(() => {
    setSource('plot', plotGeoJson(points));
    // numbered corners as DOM markers: edge i runs from corner i to corner i + 1
    markers.current.forEach((m) => m.remove());
    const map = mapRef.current;
    markers.current = map && showCorners ? points.map((p, i) => {
      const el = document.createElement('div');
      el.className = 'corner-marker';
      el.textContent = String(i);
      return new maplibregl.Marker({ element: el }).setLngLat(p).addTo(map);
    }) : [];
  }, [points, showCorners]);
  useEffect(() => setSource('footprint', props.footprint), [props.footprint]);
  useEffect(() => setSource('massing', massing), [massing]);
  useEffect(() => { hovered.current = null; setSource('sites', sites); }, [sites]);
  useEffect(() => setSource('coverage', coverage), [coverage]);

  // a plot hovered in the list lights up on the map
  useEffect(() => {
    const f = sites.features.find((x) => x.properties?.id === hoverId);
    setHover(f ? (f.properties!.fid as number) : null);
  }, [hoverId, sites]);

  useEffect(() => {
    const map = mapRef.current;
    if (map?.getLayer('buildings-3d')) map.setPaintProperty('buildings-3d', 'fill-extrusion-opacity', focus ? CONTEXT_OPACITY.focus : CONTEXT_OPACITY.browse);
  }, [focus]);

  useEffect(() => {
    if (fitTo) mapRef.current?.fitBounds(fitTo, FLY);
  }, [fitTo]);

  useEffect(() => {
    if (mapRef.current) mapRef.current.getCanvas().style.cursor = drawing ? 'crosshair' : '';
  }, [drawing]);

  useEffect(() => {
    if (!containerRef.current) return;
    const p = latest.current;

    const sources: StyleSpecification['sources'] = {
      base: { type: 'raster', tiles: [BASE_TILE_URL], tileSize: 256, attribution: BASE_ATTRIBUTION },
      plot: { type: 'geojson', data: plotGeoJson(p.points) },
      footprint: { type: 'geojson', data: p.footprint },
      massing: { type: 'geojson', data: p.massing },
      sites: { type: 'geojson', data: p.sites, promoteId: 'fid' },
      coverage: { type: 'geojson', data: p.coverage },
    };
    const layers: StyleSpecification['layers'] = [
      { id: 'background', type: 'background', paint: { 'background-color': '#f4f4f5' } },
      { id: 'basemap', type: 'raster', source: 'base', paint: { 'raster-saturation': -0.85, 'raster-brightness-min': 0.12, 'raster-contrast': -0.15, 'raster-opacity': 0.9 } },
      { id: 'coverage-line', type: 'line', source: 'coverage', paint: { 'line-color': '#5b6b75', 'line-width': 1.5, 'line-opacity': 0.6, 'line-dasharray': [4, 3] } },
    ];

    if (contextEnabled) {
      // z16 tiles already hold full footprints: deeper zooms reuse (overzoom) them instead of refetching,
      // and nothing is fetched below the zoom where buildings are drawn
      sources.context = { type: 'vector', tiles: [api.contextTilesUrl], minzoom: CONTEXT_MIN_ZOOM, maxzoom: CONTEXT_MAX_ZOOM };
    }

    // Plots stay below the 3D buildings: a ground layer drawn after extrusions is painted over their faces.
    const hover: ExpressionSpecification = ['boolean', ['feature-state', 'hover'], false];
    layers.push(
      {
        id: 'sites-fill', type: 'fill', source: 'sites',
        paint: {
          'fill-color': ['get', 'color'],
          'fill-opacity': ['case', ['get', 'selected'], 0.55, hover, 0.5, ['get', 'opacity']],
          'fill-opacity-transition': { duration: 150 },
        },
      },
      {
        id: 'sites-line', type: 'line', source: 'sites', filter: ['!', ['get', 'unverified']],
        paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'selected'], 3.5, hover, 3, 1.2] },
      },
      {
        // ground OSM shows no building on but does not tag as open: it may hold an unmapped building
        id: 'sites-line-unverified', type: 'line', source: 'sites', filter: ['get', 'unverified'],
        paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'selected'], 3.5, hover, 3, 1.2], 'line-dasharray': [2, 2] },
      },
      { id: 'plot-fill', type: 'fill', source: 'plot', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#ee8844', 'fill-opacity': 0.22 } },
      { id: 'plot-line', type: 'line', source: 'plot', paint: { 'line-color': '#bf4d20', 'line-width': 3 } },
      // the designer's footprint: a dashed ink outline, distinct from the plot's solid orange
      { id: 'footprint-fill', type: 'fill', source: 'footprint', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#0b0b0c', 'fill-opacity': 0.12 } },
      { id: 'footprint-line', type: 'line', source: 'footprint', filter: ['!=', ['geometry-type'], 'Point'], paint: { 'line-color': '#0b0b0c', 'line-width': 2.5, 'line-dasharray': [2, 1.5] } },
      { id: 'footprint-clicks', type: 'circle', source: 'footprint', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 4.5, 'circle-color': '#ffffff', 'circle-stroke-color': '#0b0b0c', 'circle-stroke-width': 2 } },
      // the option's site plan on the ground; drawn before every extrusion so it never paints over a building face
      { id: 'site-fill', type: 'fill', source: 'massing', filter: ['==', ['get', 'kind'], 'site'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.85 } },
      { id: 'site-line', type: 'line', source: 'massing', filter: ['==', ['get', 'kind'], 'site'], paint: { 'line-color': ['get', 'outline'], 'line-width': 1, 'line-opacity': 0.7 } },
    );

    if (contextEnabled) {
      layers.push({
        id: 'buildings-3d', type: 'fill-extrusion', source: 'context', 'source-layer': 'buildings', minzoom: CONTEXT_MIN_ZOOM,
        paint: {
          'fill-extrusion-color': '#c4c9d1',
          'fill-extrusion-height': ['coalesce', ['to-number', ['get', 'height_m']], 0],
          'fill-extrusion-base': ['coalesce', ['to-number', ['get', 'min_height_m']], 0],
          'fill-extrusion-opacity': p.focus ? CONTEXT_OPACITY.focus : CONTEXT_OPACITY.browse,
        },
      });
    }

    // The chosen option's solid floors, then the legal envelope as faint glass around them: the gap is room left within
    // the rules. Floors first: extrusions are depth-tested, so glass drawn first would hide the floors behind its faces.
    layers.push(
      {
        id: 'scheme-3d', type: 'fill-extrusion', source: 'massing', filter: ['==', ['get', 'kind'], 'floor'],
        paint: { 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-color': '#e8975a', 'fill-extrusion-opacity': 0.95, 'fill-extrusion-vertical-gradient': true },
      },
      {
        id: 'envelope-3d', type: 'fill-extrusion', source: 'massing', filter: ['==', ['get', 'kind'], 'envelope'],
        paint: { 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-color': '#4f9fb8', 'fill-extrusion-opacity': 0.14 },
      },
    );

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: { version: 8, sources, layers },
      center: [100.532, 13.726], zoom: 16, pitch: 55, bearing: -18, maxPitch: 70,
      fadeDuration: 150,
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');

    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, className: 'map-popup', maxWidth: '260px' });
    const siteAt = (e: maplibregl.MapMouseEvent): MapGeoJSONFeature | undefined => map.queryRenderedFeatures(e.point, { layers: ['sites-fill'] })[0];

    map.on('click', (e) => {
      if (latest.current.drawing) { latest.current.onAddPoint([e.lngLat.lng, e.lngLat.lat]); return; }
      const hit = siteAt(e);
      if (hit?.properties?.id) latest.current.onSelectSite(String(hit.properties.id));
    });
    map.on('mousemove', 'sites-fill', (e) => {
      if (latest.current.drawing) return;
      const hit = e.features?.[0];
      if (!hit) return;
      map.getCanvas().style.cursor = 'pointer';
      setHover(hit.properties.fid as number);
      popup.setLngLat(e.lngLat).setHTML(hoverCard(hit.properties)).addTo(map);
    });
    map.on('mouseleave', 'sites-fill', () => {
      if (!latest.current.drawing) map.getCanvas().style.cursor = '';
      setHover(null);
      popup.remove();
    });
    const emitView = () => { const b = map.getBounds(); latest.current.onViewChange([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]); };
    map.on('load', emitView);
    map.on('moveend', emitView);
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    if (contextEnabled) {
      // Only failures of the 3D context source count: basemap tile hiccups and requests cancelled by panning are not
      // errors the user can act on. MapLibre never retries a failed tile, so failed context tiles are refetched with
      // backoff; the warning shows only when a retry fails too (a brief API restart stays silent) and clears on success.
      let failures = 0;
      map.on('error', (e: maplibregl.ErrorEvent & { sourceId?: string }) => {
        const err = e.error as (Error & { status?: number }) | undefined;
        if (e.sourceId !== 'context' || err?.name === 'AbortError') return;
        if (failures > 0) onMapError(`3D context tiles failed${err?.status ? ` (HTTP ${err.status})` : ''}. Buildings may be missing; retrying. Check the API and Supabase if this stays.`);
        if (retryTimer === undefined) {
          const delay = Math.min(CONTEXT_RETRY_MAX_MS, CONTEXT_RETRY_BASE_MS * 2 ** failures);
          failures += 1;
          retryTimer = setTimeout(() => { retryTimer = undefined; map.refreshTiles('context'); }, delay);
        }
      });
      map.on('data', (e: maplibregl.MapDataEvent & { sourceId?: string; tile?: unknown }) => {
        if (failures > 0 && e.dataType === 'source' && e.sourceId === 'context' && e.tile) { failures = 0; onMapError(''); }
      });
    }
    mapRef.current = map;

    return () => {
      clearTimeout(retryTimer);
      popup.remove(); markers.current.forEach((m) => m.remove()); map.remove(); mapRef.current = null;
    };
  }, [contextEnabled, onMapError]);

  // the outer box positions the map: maplibre-gl.css sets the map element itself to position: relative
  return <div className="absolute inset-0"><div className="h-full w-full" ref={containerRef} aria-label="Silom map; hover a plot to see what it allows, click to select it, or click to add plot corners while drawing" /></div>;
}
