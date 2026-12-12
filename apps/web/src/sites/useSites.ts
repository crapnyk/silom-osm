// Screened sites for the current map view. Waits for the map to settle, cancels the
// previous request when the view changes, and keeps the last good list meanwhile.
import { useEffect, useState } from 'react';
import type { BBox, SiteList } from '@massing/contracts';
import { api } from '../api/client';

const SETTLE_MS = 350;

export function useSites(bbox: BBox | null, buildingType: string, enabled: boolean) {
  const [list, setList] = useState<SiteList | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!enabled || !bbox || !buildingType) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      api.sites(bbox, buildingType, ctrl.signal)
        .then((l) => { setList(l); setError(''); })
        .catch((e: unknown) => { if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : 'Could not load sites.'); })
        .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    }, SETTLE_MS);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [bbox, buildingType, enabled]);

  return { list, loading, error };
}
