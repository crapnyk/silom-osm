// What the backend offers: building types with their assumptions, and whether 3D context is available.
// Keeps retrying with backoff while the API is unreachable, so a page opened during an API restart connects on its own.
import { useEffect, useState } from 'react';
import type { ProgramEntry } from '@massing/contracts';
import { api, type ApiHealth } from '../api/client';

const RETRY_BASE_MS = 1500; // doubles per failed attempt
const RETRY_MAX_MS = 20000;

export function useCatalog() {
  const [health, setHealth] = useState<ApiHealth | null>(null);
  const [programs, setPrograms] = useState<ProgramEntry[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = (attempt: number) => {
      Promise.all([api.health(), api.programs()])
        .then(([h, p]) => {
          if (!active) return;
          setHealth(h);
          setPrograms(p);
          setError('');
        })
        .catch((e: unknown) => {
          if (!active) return;
          const delay = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** attempt);
          const reason = e instanceof Error && e.message !== 'Failed to fetch' ? ` (${e.message})` : '';
          setError(`Cannot reach the design engine${reason}. Retrying in ${Math.round(delay / 1000)} s.`);
          timer = setTimeout(() => load(attempt + 1), delay);
        });
    };
    load(0);
    return () => { active = false; clearTimeout(timer); };
  }, []);

  return { health, programs, error };
}
