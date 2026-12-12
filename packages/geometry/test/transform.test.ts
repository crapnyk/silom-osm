// Footprint fitting helpers: where a shape can go, and rigid transforms.
import { describe, expect, it } from 'vitest';
import { area, centroidOf, placements, pointInPolygon, rotate, translate, type MultiPoly, type XY } from '../src';

const sq = (x0: number, y0: number, x1: number, y1: number): XY[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const inFree = (free: MultiPoly, p: XY) => free.some((poly) => pointInPolygon(p, poly));

describe('placements', () => {
  it('a 4 m square fits a 10 m square with its centre anywhere in the middle 6 m', () => {
    expect(area(placements([[sq(0, 0, 10, 10)]], [sq(-2, -2, 2, 2)]))).toBeCloseTo(36, 1);
  });

  it('nothing fits when the shape is larger than the region', () => {
    expect(placements([[sq(0, 0, 10, 10)]], [sq(-6, -6, 6, 6)])).toEqual([]);
  });

  it('in a concave L region, a 6 m square fits only along the arms', () => {
    const L: MultiPoly = [[[[0, 0], [30, 0], [30, 8], [8, 8], [8, 30], [0, 30]]]];
    const free = placements(L, [sq(-3, -3, 3, 3)]);
    expect(inFree(free, [4, 20])).toBe(true);
    expect(inFree(free, [20, 4])).toBe(true);
    expect(inFree(free, [20, 20])).toBe(false); // outside the region
    expect(inFree(free, [6, 6])).toBe(false); // the square would cross the inner corner
  });

  it('fits a shape made of several convex parts by its real outline, not its bounding box', () => {
    const L: MultiPoly = [[[[0, 0], [30, 0], [30, 8], [8, 8], [8, 30], [0, 30]]]];
    // an L of two 6 m-deep arms, 24 m long, with its reference point in the corner square
    const arms = [sq(-3, -3, 21, 3), sq(-3, -3, 3, 21)];
    const free = placements(L, arms);
    expect(inFree(free, [4, 4])).toBe(true); // the L sits in the corner, arms along the region's arms
    expect(placements(L, [sq(-3, -3, 21, 21)])).toEqual([]); // its 24 m bounding box would not fit anywhere
    // rotated 180°, the L points away from the region's arms and cannot fit
    expect(placements(L, rotate([[arms[0]], [arms[1]]], Math.PI).map((p) => p[0]))).toEqual([]);
  });

  it('keeps a shape off holes in the region', () => {
    const free = placements([[sq(0, 0, 20, 20), sq(8, 8, 12, 12)]], [sq(-3, -3, 3, 3)]);
    expect(inFree(free, [10, 10])).toBe(false);
    expect(inFree(free, [4, 4])).toBe(true);
  });
});

describe('transforms', () => {
  it('rotates about the origin and translates', () => {
    const r = rotate([[[[1, 0], [2, 0], [2, 1]]]], Math.PI / 2);
    expect(r[0][0][0][0]).toBeCloseTo(0);
    expect(r[0][0][0][1]).toBeCloseTo(1);
    expect(translate([[[[0, 0]]]], [3, 4])[0][0][0]).toEqual([3, 4]);
  });

  it('finds the centroid of a square, holes pulling it away', () => {
    expect(centroidOf([[sq(0, 0, 10, 10)]])).toEqual([5, 5]);
    expect(centroidOf([[sq(0, 0, 10, 10), [[2, 2], [2, 4], [4, 4], [4, 2]]]])[0]).toBeGreaterThan(5);
  });
});
