// The footprint being drawn: the chosen tool, the clicks of the shape in progress, and the shapes placed so far.
// A shape is complete after its kind's clicks (a polygon when closed); the API then builds all the shapes and
// returns the outline and area the engine will use. Input state only: no geometry is computed here.
import { useCallback, useRef, useState } from 'react';
import type { Footprint, FootprintPreview, FootprintShape, LonLat } from '@massing/contracts';
import { MAX_FOOTPRINT_SHAPES, SHAPE_CLICKS, type FootprintShapeKind } from '@massing/contracts/footprint-kinds';
import { api } from '../api/client';

export interface FootprintDraft {
  tool: FootprintShapeKind;
  sides: number; // for a regular polygon
  shapes: FootprintShape[];
  clicks: LonLat[];
  preview: FootprintPreview | null; // the placed shapes, as the engine builds them
  pending: boolean;
  error: string;
  full: boolean; // no more shapes can be added
  setTool: (tool: FootprintShapeKind) => void;
  setSides: (sides: number) => void;
  addClick: (p: LonLat) => void;
  closePolygon: () => void;
  undo: () => void;
  removeShape: (index: number) => void;
  load: (shapes: Footprint) => void; // start from these shapes (empty: a fresh draft)
}

const DEFAULT_SIDES = 6;

export function useFootprintDraft(): FootprintDraft {
  const [tool, setToolState] = useState<FootprintShapeKind>('polygon');
  const [sides, setSides] = useState(DEFAULT_SIDES);
  const [shapes, setShapes] = useState<FootprintShape[]>([]);
  const [clicks, setClicks] = useState<LonLat[]>([]);
  const [preview, setPreview] = useState<FootprintPreview | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const latest = useRef(0); // only the newest preview request may update the draft

  /** Ask the engine to build these shapes; they become the draft only if it can. */
  const propose = useCallback((next: FootprintShape[]) => {
    const id = ++latest.current;
    setClicks([]);
    setError('');
    if (!next.length) { setShapes([]); setPreview(null); setPending(false); return; }
    setPending(true);
    api.previewFootprint(next)
      .then((p) => { if (id === latest.current) { setShapes(next); setPreview(p); } })
      .catch((e: unknown) => { if (id === latest.current) setError(e instanceof Error ? e.message : 'The shape could not be built.'); })
      .finally(() => { if (id === latest.current) setPending(false); });
  }, []);

  const full = shapes.length >= MAX_FOOTPRINT_SHAPES;

  const addClick = useCallback((p: LonLat) => {
    if (full || pending) return;
    const next = [...clicks, p];
    const need = SHAPE_CLICKS[tool];
    if (need !== null && next.length >= need) {
      const shape = (tool === 'regular' ? { kind: tool, points: next, sides } : { kind: tool, points: next }) as FootprintShape;
      propose([...shapes, shape]);
    } else setClicks(next);
  }, [clicks, tool, sides, shapes, full, pending, propose]);

  const closePolygon = useCallback(() => {
    if (tool === 'polygon' && clicks.length >= 3) propose([...shapes, { kind: 'polygon', points: clicks }]);
  }, [tool, clicks, shapes, propose]);

  const undo = useCallback(() => {
    if (clicks.length) setClicks((c) => c.slice(0, -1));
    else if (shapes.length) propose(shapes.slice(0, -1));
  }, [clicks.length, shapes, propose]);

  return {
    tool, sides, shapes, clicks, preview, pending, error, full,
    setTool: (t) => { setToolState(t); setClicks([]); setError(''); },
    setSides,
    addClick, closePolygon, undo,
    removeShape: (i) => propose(shapes.filter((_, k) => k !== i)),
    load: (s) => { setToolState('polygon'); propose(s); },
  };
}
