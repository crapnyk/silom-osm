// The only place the web app talks to the backend. All calculation happens behind these calls.
import type { DesignRequest, DesignRun, PackManifest, ProgramEntry } from '@massing/contracts';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8787';
const READ_TIMEOUT_MS = 15_000;
const DESIGN_TIMEOUT_MS = 60_000;

export interface ApiHealth { ok: boolean; configured: boolean; rulesSource: string }

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = READ_TIMEOUT_MS): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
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
  getDesign: (id: string) => request<DesignRun>(`/v1/designs/${encodeURIComponent(id)}`),
  contextTilesUrl: `${API_BASE_URL}/v1/context/tiles/{z}/{x}/{y}`,
};
