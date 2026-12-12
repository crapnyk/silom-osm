// What the backend offers: building types with their assumptions, and whether 3D context is available.
import { useEffect, useState } from 'react';
import type { ProgramEntry } from '@massing/contracts';
import { api, type ApiHealth } from '../api/client';

export function useCatalog() {
  const [health, setHealth] = useState<ApiHealth | null>(null);
  const [programs, setPrograms] = useState<ProgramEntry[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([api.health(), api.programs()])
      .then(([h, p]) => {
        if (!active) return;
        setHealth(h);
        setPrograms(p);
      })
      .catch((e: unknown) => active && setError(e instanceof Error ? e.message : 'Could not reach the API.'));
    return () => { active = false; };
  }, []);

  return { health, programs, error };
}
