import { useEffect, useRef } from 'react';
import maplibregl, { GeoJSONSource, type StyleSpecification } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { api } from '../api/client';

type LonLat = [number, number];
export type ViewBounds = [number, number, number, number]; // west, south, east, north

const BASE_TILE_URL = import.meta.env.VITE_BASE_TILE_URL ??
  'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

function plotGeoJson(points: LonLat[]): FeatureCollection {
  const features: FeatureCollection['features'] = [];
  points.forEach((point, index) => {
    features.push({
      type: 'Feature',
      properties: { index },
      geometry: { type: 'Point', coordinates: point },
    });
  });
  if (points.length === 2) {
    features.push({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: points },
    });
  } else if (points.length >= 3) {
    features.push({
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: [[...points, points[0]]] },
    });
  }
  return { type: 'FeatureCollection', features };
}

interface MapPanelProps {
  points: LonLat[];
  massing: FeatureCollection; // envelope bands or scheme floors, from massing.ts
  sites: FeatureCollection; // screened parcels, from sites-layer.ts
  coverage: FeatureCollection; // outline of the area the parcel source covers, from sites-layer.ts
  fitTo: [number, number, number, number] | null; // frame the camera on a new result
  drawing: boolean;
  contextEnabled: boolean;
  onAddPoint: (point: LonLat) => void;
  onSelectSite: (id: string) => void;
  onViewChange: (bounds: ViewBounds) => void;
  onMapError: (message: string) => void;
}

export default function MapPanel({ points, massing, sites, coverage, fitTo, drawing, contextEnabled, onAddPoint, onSelectSite, onViewChange, onMapError }: MapPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const pointsRef = useRef(points);
  const massingRef = useRef(massing);
  const sitesRef = useRef(sites);
  const coverageRef = useRef(coverage);
  const onSelectSiteRef = useRef(onSelectSite);
  const onViewChangeRef = useRef(onViewChange);
  const drawingRef = useRef(drawing);
  const onAddPointRef = useRef(onAddPoint);

  useEffect(() => {
    pointsRef.current = points;
    const source = mapRef.current?.getSource('plot');
    if (source instanceof GeoJSONSource) source.setData(plotGeoJson(points));
  }, [points]);

  useEffect(() => {
    massingRef.current = massing;
    const source = mapRef.current?.getSource('massing');
    if (source instanceof GeoJSONSource) source.setData(massing);
  }, [massing]);

  useEffect(() => {
    sitesRef.current = sites;
    const source = mapRef.current?.getSource('sites');
    if (source instanceof GeoJSONSource) source.setData(sites);
  }, [sites]);

  useEffect(() => {
    coverageRef.current = coverage;
    const source = mapRef.current?.getSource('coverage');
    if (source instanceof GeoJSONSource) source.setData(coverage);
  }, [coverage]);

  useEffect(() => {
    onSelectSiteRef.current = onSelectSite;
    onViewChangeRef.current = onViewChange;
  }, [onSelectSite, onViewChange]);

  useEffect(() => {
    if (fitTo) mapRef.current?.fitBounds(fitTo, { padding: 120, maxZoom: 18, pitch: 60, duration: 900 });
  }, [fitTo]);

  useEffect(() => {
    drawingRef.current = drawing;
  }, [drawing]);

  useEffect(() => {
    onAddPointRef.current = onAddPoint;
  }, [onAddPoint]);

  useEffect(() => {
    if (!containerRef.current) return;

    const sources: StyleSpecification['sources'] = {
      base: {
        type: 'raster',
        tiles: [BASE_TILE_URL],
        tileSize: 256,
        attribution: '&copy; OpenStreetMap contributors',
      },
      plot: {
        type: 'geojson',
        data: plotGeoJson(pointsRef.current),
      },
      massing: {
        type: 'geojson',
        data: massingRef.current,
      },
      sites: {
        type: 'geojson',
        data: sitesRef.current,
      },
      coverage: {
        type: 'geojson',
        data: coverageRef.current,
      },
    };
    const layers: StyleSpecification['layers'] = [
      { id: 'background', type: 'background', paint: { 'background-color': '#e7e5df' } },
      { id: 'basemap', type: 'raster', source: 'base' },
      // where candidate plots exist at all (the parcel source's coverage)
      { id: 'coverage-line', type: 'line', source: 'coverage', paint: { 'line-color': '#5b6b75', 'line-width': 1.5, 'line-opacity': 0.6, 'line-dasharray': [4, 3] } },
    ];

    if (contextEnabled) {
      sources.context = {
        type: 'vector',
        tiles: [api.contextTilesUrl],
        minzoom: 0,
        maxzoom: 22,
      };
      layers.push(
        {
          id: 'roads',
          type: 'line',
          source: 'context',
          'source-layer': 'roads',
          paint: { 'line-color': '#667a89', 'line-width': 1.5, 'line-opacity': 0.75 },
        },
      );
    }

    // Keep candidate sites (fill and outline) and the selected-plot fill below 3D buildings: a ground layer
    // drawn after extrusions is painted over their faces in a pitched view, so sites look like they sit on towers.
    layers.push(
      {
        id: 'sites-fill',
        type: 'fill',
        source: 'sites',
        paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['get', 'selected'], 0.6, ['get', 'opacity']] },
      },
      {
        id: 'sites-line',
        type: 'line',
        source: 'sites',
        filter: ['!', ['get', 'unverified']],
        paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'selected'], 3, 1] },
      },
      {
        // ground OSM shows no building on but does not tag as open: it may hold an unmapped building
        id: 'sites-line-unverified',
        type: 'line',
        source: 'sites',
        filter: ['get', 'unverified'],
        paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'selected'], 3, 1], 'line-dasharray': [2, 2] },
      },
      {
        id: 'plot-fill',
        type: 'fill',
        source: 'plot',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': '#ee8844', 'fill-opacity': 0.24 },
      },
    );

    if (contextEnabled) {
      layers.push({
        id: 'buildings-3d',
        type: 'fill-extrusion',
        source: 'context',
        'source-layer': 'buildings',
        minzoom: 14,
        paint: {
          'fill-extrusion-color': '#8296a3',
          'fill-extrusion-height': ['coalesce', ['to-number', ['get', 'height_m']], 0],
          'fill-extrusion-base': ['coalesce', ['to-number', ['get', 'min_height_m']], 0],
          'fill-extrusion-opacity': 1,
        },
      });
    }

    // Legal envelope as translucent glass; scheme floors solid. Heights are metres above ground.
    layers.push(
      {
        id: 'envelope-3d',
        type: 'fill-extrusion',
        source: 'massing',
        filter: ['==', ['get', 'kind'], 'envelope'],
        paint: {
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-color': '#4f9fb8',
          'fill-extrusion-opacity': 0.38,
        },
      },
      {
        id: 'scheme-3d',
        type: 'fill-extrusion',
        source: 'massing',
        filter: ['==', ['get', 'kind'], 'floor'],
        paint: {
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-color': '#e8a25a',
          'fill-extrusion-opacity': 0.92,
        },
      },
    );

    layers.push(
      {
        id: 'plot-line',
        type: 'line',
        source: 'plot',
        paint: { 'line-color': '#bf4d20', 'line-width': 3 },
      },
      {
        id: 'plot-points',
        type: 'circle',
        source: 'plot',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: { 'circle-radius': 5, 'circle-color': '#bf4d20', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 },
      },
      {
        id: 'plot-point-labels',
        type: 'symbol',
        source: 'plot',
        filter: ['==', ['geometry-type'], 'Point'],
        layout: {
          'text-field': ['to-string', ['get', 'index']],
          'text-size': 11,
          'text-offset': [0, 1.2],
          'text-allow-overlap': true,
        },
        paint: { 'text-color': '#54210f', 'text-halo-color': '#fff', 'text-halo-width': 1.5 },
      },
    );

    const style: StyleSpecification = {
      version: 8,
      sources,
      layers,
    };

    const map = new maplibregl.Map({
      container: containerRef.current,
      style,
      center: [100.532, 13.726],
      zoom: 16,
      pitch: 55,
      bearing: -18,
      maxPitch: 70,
    });
    map.addControl(new maplibregl.NavigationControl(), 'top-right');
    map.on('click', (event) => {
      if (drawingRef.current) {
        onAddPointRef.current([event.lngLat.lng, event.lngLat.lat]);
        return;
      }
      if (map.getLayer('buildings-3d') && map.queryRenderedFeatures(event.point, { layers: ['buildings-3d'] }).length) return;
      const hit = map.queryRenderedFeatures(event.point, { layers: ['sites-fill'] })[0];
      if (hit?.properties?.id) onSelectSiteRef.current(String(hit.properties.id));
    });
    map.on('mouseenter', 'sites-fill', () => { if (!drawingRef.current) map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'sites-fill', () => { map.getCanvas().style.cursor = ''; });
    const emitView = () => {
      const b = map.getBounds();
      onViewChangeRef.current([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
    };
    map.on('load', emitView);
    map.on('moveend', emitView);
    if (contextEnabled) {
      map.on('error', () => onMapError('3D context tiles failed. Check Supabase and API configuration.'));
    }
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [contextEnabled, onMapError]);

  return <div className="map-canvas" ref={containerRef} aria-label="Silom map; click a site to select it, or click to add plot corners while drawing" />;
}
