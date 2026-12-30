import { describe, expect, it } from 'vitest';
import { cellAt, cellColumns, cellLoops, gridSize, stackedLevels, trianglesToCells, type Cells, type Loop, type Triangle } from './raster.js';

/* copied with raster.ts from mabelguide-gamecube's plugin/wind-waker/tools/raster.test.ts */

const tri = (a: [number, number], b: [number, number], c: [number, number]): Triangle => [
    { x: a[0], y: 0, z: a[1] },
    { x: b[0], y: 0, z: b[1] },
    { x: c[0], y: 0, z: c[1] },
];
const block = (x0: number, z0: number, x1: number, z1: number): Triangle[] => [
    tri([x0, z0], [x1, z0], [x1, z1]),
    tri([x0, z0], [x1, z1], [x0, z1]),
];

/* even-odd fill of loops at a point */
function inside(loops: readonly Loop[], x: number, z: number): boolean {
    let odd = false;
    for (const loop of loops) {
        loop.forEach(([x1, z1], k) => {
            const [x2, z2] = loop[(k + 1) % loop.length] ?? [x1, z1];
            if (z1 > z !== z2 > z && x < x1 + ((z - z1) * (x2 - x1)) / (z2 - z1)) odd = !odd;
        });
    }
    return odd;
}

describe('gridSize', () => {
    it('gives about `across` cells along the longer side, at least 1 unit', () => {
        expect(gridSize(1000, 4000, 100)).toBe(40);
        expect(gridSize(50, 20, 100)).toBe(1);
        expect(gridSize(16000, 100, 160)).toBe(100);
    });
});

describe('trianglesToCells', () => {
    it('fills the cells whose centres a triangle covers, edges included', () => {
        /* a right triangle over cells (0..3, 0..3): its hypotenuse passes through the diagonal
         * cells' centres */
        expect(trianglesToCells([tri([0, 0], [40, 0], [0, 40])], 10).size).toBe(10);
        expect(trianglesToCells([tri([0, 0], [10, 0], [20, 0])], 10).size).toBe(0);
    });

    it('refuses a corner that is not a number rather than looping on it', () =>
        expect(() => trianglesToCells([tri([0, 0], [Infinity, 0], [0, 10])], 10)).toThrow(/outside a 10-unit grid/));
});

describe('cellLoops', () => {
    it('outlines a block as one loop of its four corners', () => {
        const loops = cellLoops(trianglesToCells(block(0, 0, 40, 40), 10), 10);
        expect(loops).toHaveLength(1);
        expect(new Set(loops[0]?.map(p => p.join(',')))).toEqual(new Set(['0,0', '40,0', '40,40', '0,40']));
    });

    /* a small rock at the chart's far corner, on the fine grid its own size gives: its cells' indices
     * run past 40000, where the first packing of (i, j) wrapped into the next column */
    it('outlines a small block far out on the sea where it is', () => {
        const g = gridSize(600, 600, 160);
        const loops = cellLoops(trianglesToCells(block(300000, 300000, 300600, 300600), g), g);
        expect(loops).toHaveLength(1);
        expect(inside(loops, 300300, 300300)).toBe(true);
        expect(inside(loops, 300300, -20000)).toBe(false);
        for (const [x, z] of loops[0] ?? []) {
            expect(x).toBeGreaterThanOrEqual(300000 - g);
            expect(z).toBeGreaterThanOrEqual(300000 - g);
        }
    });

    it('outlines a hole as a loop of its own, so even-odd leaves it empty', () => {
        const ring: Cells = trianglesToCells(block(0, 0, 30, 30), 10);
        for (const key of trianglesToCells(block(12, 12, 18, 18), 10)) ring.delete(key);
        expect(ring.size).toBe(8);
        const loops = cellLoops(ring, 10);
        expect(loops).toHaveLength(2);
        expect(inside(loops, 5, 5)).toBe(true);
        expect(inside(loops, 15, 15)).toBe(false);
        expect(inside(loops, 35, 35)).toBe(false);
    });

    it('closes loops that touch at a corner', () => {
        const loops = cellLoops(trianglesToCells([...block(0, 0, 10, 10), ...block(10, 10, 20, 20)], 10), 10);
        expect(loops.flat()).toHaveLength(8);
        expect(inside(loops, 5, 5)).toBe(true);
        expect(inside(loops, 15, 15)).toBe(true);
        expect(inside(loops, 15, 5)).toBe(false);
    });

    it('draws nothing for no cells', () => expect(cellLoops(new Set(), 10)).toEqual([]));
});

describe('cellColumns and stackedLevels', () => {
    const at = (y: number) => block(0, 0, 10, 10).map(([a, b, c]): Triangle => [{ ...a, y }, { ...b, y }, { ...c, y }]);

    it('gives every height over a cell, highest first, counting those close under another as it', () => {
        const columns = cellColumns([...at(0), ...at(90), ...at(100), ...at(76)], 10);
        expect([...columns].map(([key, ys]) => [key, [...new Set(ys)]])).toEqual([[cellAt(5, 5, 10), [100, 90, 76, 0]]]);
        /* 90 and 76 are within 25 of 100; 0 is a floor of its own */
        expect([...stackedLevels(columns, 25)]).toEqual([[cellAt(5, 5, 10), [100, 0]]]);
    });

    it('measures from the last height kept: one 25 lower is another floor', () => {
        expect([...stackedLevels(cellColumns([...at(100), ...at(75), ...at(50)], 10), 25).values()]).toEqual([[100, 75, 50]]);
    });
});
