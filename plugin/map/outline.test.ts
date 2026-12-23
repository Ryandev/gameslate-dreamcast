import { describe, expect, it } from 'vitest';
import { outlineOf, type Segment } from './outline.js';
import type { Triangle } from './raster.js';

const p = (x: number, z: number, y = 0) => ({ x, y, z });
/* a level floor of two triangles */
const floor = (x0: number, x1: number, z0: number, z1: number, y = 0): Triangle[] => [
    [p(x0, z0, y), p(x0, z1, y), p(x1, z0, y)],
    [p(x1, z0, y), p(x0, z1, y), p(x1, z1, y)],
];
const by = { step: 5, past: 1 };
const total = (segments: readonly Segment[]) => segments.reduce((n, [a, b]) => n + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);

describe('outlineOf', () => {
    it('SA-23: is the outside edges, not the seam between two triangles or two floors', () => {
        expect(total(outlineOf(floor(0, 100, 0, 50), by))).toBeCloseTo(300);
        expect(total(outlineOf([...floor(0, 100, 0, 50), ...floor(100, 200, 0, 50)], by))).toBeCloseTo(500);
    });

    it('is the same whichever way round the triangles go', () => {
        const turned = floor(0, 100, 0, 50).map(([a, b, c]): Triangle => [a, c, b]);
        expect(total(outlineOf(turned, by))).toBeCloseTo(300);
    });

    it('takes no crack narrower than it looks past for an edge, and a wider gap for one', () => {
        const beside = (gap: number) => total(outlineOf([...floor(0, 100, 0, 50), ...floor(100 + gap, 200 + gap, 0, 50)], by));
        expect(beside(0.5)).toBeCloseTo(500);
        expect(beside(3)).toBeCloseTo(600);
    });

    it('draws no edge over ground at another height, and the rest of that edge still', () => {
        /* a slab over the middle of a wide floor, and one half off it */
        const wide = floor(0, 100, 0, 100);
        expect(total(outlineOf([...wide, ...floor(40, 60, 40, 60, 30)], by))).toBeCloseTo(400);
        const out = outlineOf(floor(80, 120, 40, 60, 30), { ...by, hidden: wide });
        expect(total(out)).toBeCloseTo(20 + 20 + 20);
        expect(Math.min(...out.flat().map(q => q[0]))).toBeCloseTo(100);
    });

    it('takes a triangle with no area for nothing', () => {
        expect(outlineOf([[p(0, 0), p(10, 0), p(20, 0)]], by)).toEqual([]);
    });
});
