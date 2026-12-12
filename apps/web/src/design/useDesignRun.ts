// Sends a design request and keeps the latest answer; an older answer never overwrites a newer request.
// The previous result stays on screen while a new one is computed (call clear() to drop it).
import { useCallback, useRef, useState } from 'react';
import type { DesignRequest, DesignRun } from '@massing/contracts';
import { api } from '../api/client';

export function useDesignRun() {
  const [run, setRun] = useState<DesignRun | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const latest = useRef(0);

  const start = useCallback(async (request: DesignRequest) => {
    const id = ++latest.current;
    setRunning(true);
    setError('');
    try {
      const result = await api.createDesign(request);
      if (id === latest.current) setRun(result);
    } catch (e) {
      if (id === latest.current) setError(e instanceof Error ? e.message : 'The design request failed.');
    } finally {
      if (id === latest.current) setRunning(false);
    }
  }, []);

  const clear = useCallback(() => {
    latest.current++;
    setRun(null);
    setError('');
    setRunning(false);
  }, []);

  return { run, running, error, setError, start, clear };
}
