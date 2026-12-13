// The only place the web app talks to the backend. All calculation happens behind these calls.
import type { BBox, DesignRequest, DesignRun, FloorPlanRequest, FloorPlanSet, Footprint, FootprintPreview, PackManifest, ProgramEntry, Site, SiteList } from '@massing/contracts';

// absolute, so a same-site base such as /api also works where a full URL is needed (map tile sources)
const API_BASE_URL = new URL(import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8787', window.location.origin).href.replace(/\/+$/, '');
const READ_TIMEOUT_MS = 15_000;
const DESIGN_TIMEOUT_MS = 60_000;

export interface ApiHealth { ok: boolean; configured: boolean; rulesSource: string }

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = READ_TIMEOUT_MS): Promise<T> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
    headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string; code?: string } | null;
    throw new ApiError(body?.error ?? `API request failed (${response.status}).`, response.status, body?.code);
  }
  return (await response.json()) as T;
}

export const api = {
  baseUrl: API_BASE_URL,
  health: () => request<ApiHealth>('/healthz'),
  programs: () => request<ProgramEntry[]>('/v1/programs'),
  rulesets: () => request<PackManifest[]>('/v1/rulesets'),
  createDesign: (body: DesignRequest) => request<DesignRun>('/v1/designs', { method: 'POST', body: JSON.stringify(body) }, DESIGN_TIMEOUT_MS),
  floorPlans: (body: FloorPlanRequest, signal?: AbortSignal) =>
    request<FloorPlanSet>('/v1/floor-plans', { method: 'POST', body: JSON.stringify(body), signal }, DESIGN_TIMEOUT_MS),
  previewFootprint: (shapes: Footprint, signal?: AbortSignal) =>
    request<FootprintPreview>('/v1/footprints/preview', { method: 'POST', body: JSON.stringify({ shapes }), signal }),
  getDesign: (id: string) => request<DesignRun>(`/v1/designs/${encodeURIComponent(id)}`),
  sites: (bbox: BBox, buildingType: string, signal?: AbortSignal) =>
    request<SiteList>(`/v1/sites?${new URLSearchParams({ bbox: bbox.join(','), buildingType })}`, { signal }, DESIGN_TIMEOUT_MS),
  site: (id: string, buildingType: string) =>
    request<Site>(`/v1/sites/${encodeURIComponent(id)}?${new URLSearchParams({ buildingType })}`),
  contextTilesUrl: `${API_BASE_URL}/v1/context/tiles/{z}/{x}/{y}`,
};
