// GeoJSON files imported into a bundle (esbuild loads .geojson as JSON; see build.mjs).
declare module '*.geojson' {
  const value: unknown;
  export default value;
}
