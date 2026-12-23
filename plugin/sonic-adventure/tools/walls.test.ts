import { describe, expect, it } from 'vitest';
import type { Triangle } from '../../dreamcast/ninja.js';
import { cellAt } from '../../map/raster.js';
import { SA_SURFACE } from './lands.js';
import { floorWalls, wallsOf } from './walls.js';

const p = (x: number, y: number, z: number) => ({ x, y, z });
/* a wall from one spot (x, z) to another, from y0 to y1: its front is to the right of the way from
 * the first to the second, seen from above with x right and z down, so along +x it's towards +z */
const wallFrom = ([x0, z0]: readonly [number, number], [x1, z1]: readonly [number, number], y0 = 0, y1 = 50): Triangle[] => [
    [p(x0, y0, z0), p(x1, y0, z1), p(x0, y1, z0)],
    [p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z0)],
];
const wallAt = (x0: number, x1: number, y0: number, y1: number, z = 0) => wallFrom([x0, z], [x1, z], y0, y1);
const solid = (triangles: readonly Triangle[]) => [{ flags: SA_SURFACE.solid, triangles }];
const CELL = 5;
/* a floor over x and z from 0 to 100 at a height, by cell */
const floorAt = (y: number) => {
    const cells = new Map<number, number>();
    for (let x = CELL / 2; x < 100; x += CELL) for (let z = CELL / 2; z < 100; z += CELL) cells.set(cellAt(x, z, CELL), y);
    return cells;
};
const lines = (triangles: readonly Triangle[], floorY: number) =>
    floorWalls(wallsOf(solid(triangles)), floorAt(floorY), CELL).map(l => l.map(s => s.map(v => Math.round(v))));

describe('wallsOf', () => {
    it('keeps solid triangles on edge, with their front and the heights they span', () => {
        const [wall, ...rest] = wallsOf(solid([[p(0, 10, 0), p(20, 10, 0), p(0, 40, 0)]]));
        expect(rest).toEqual([]);
        expect([wall?.bottom, wall?.top]).toEqual([10, 40]);
        expect(wall?.front.map(v => v + 0)).toEqual([0, 1]);
        expect([wall?.from[0], wall?.to[0]].sort()).toEqual([0, 20]);
    });

    it('leaves out floors, slopes, kerbs, and what only draws', () => {
        const floor: Triangle = [p(0, 0, 0), p(0, 0, 50), p(50, 0, 0)];
        const slope: Triangle = [p(0, 0, 0), p(50, 0, 0), p(0, 50, 50)];
        const kerb = wallAt(0, 50, 0, 11);
        expect(wallsOf(solid([floor, slope, ...kerb]))).toEqual([]);
        expect(wallsOf([{ flags: SA_SURFACE.drawn, triangles: wallAt(0, 50, 0, 50) }])).toEqual([]);
        expect(wallsOf(solid(wallAt(0, 50, 0, 12)))).toHaveLength(2);
    });

    it('keeps a wall that leans 10°, not a bank that leans 25°', () => {
        const leaning = (deg: number): Triangle => [p(0, 0, 0), p(50, 0, 0), p(0, 50, -50 * Math.tan((deg * Math.PI) / 180))];
        expect([10, 25].map(deg => wallsOf(solid([leaning(deg)])).length)).toEqual([1, 0]);
    });
});

describe('floorWalls', () => {
    it("SA-21: draws a floor's wall once, its two triangles one line", () => {
        expect(lines(wallAt(0, 100, 0, 50), 0)).toEqual([[[0, 0], [100, 0]]]);
    });

    it("SA-21: leaves out another floor's walls: one above, one below, and one that stops at the floor", () => {
        const wall = wallAt(0, 100, 100, 150);
        expect(lines(wall, 100)).toHaveLength(1);
        expect(lines(wall, 0)).toEqual([]);
        expect(lines(wall, 200)).toEqual([]);
        expect(lines(wall, 145)).toEqual([]);
    });

    it('draws only the stretch with the floor in front of it, not behind', () => {
        expect(lines(wallAt(-100, 200, 0, 50), 0)).toEqual([[[0, 0], [100, 0]]]);
        /* the same wall at the far side faces away from the floor */
        expect(lines(wallAt(0, 100, 0, 50, 100), 0)).toEqual([]);
    });

    it('draws a wall whichever way it runs, where the floor is in front of it', () => {
        expect(lines(wallFrom([0, 100], [0, 0]), 0)).toEqual([[[0, 0], [0, 100]]]);
        expect(lines(wallFrom([0, 0], [0, 100]), 0)).toEqual([]);
        expect(lines(wallFrom([20, 80], [80, 20]), 0)).toEqual([[[20, 80], [80, 20]]]);
        /* the floor's corner cut off, its wall facing the floor and then facing away */
        expect(lines(wallFrom([-20, 30], [30, -20]), 0)).toHaveLength(1);
        expect(lines(wallFrom([30, -20], [-20, 30]), 0)).toEqual([]);
    });

    it('keeps two walls side by side, and two that meet at a corner, apart', () => {
        expect(lines([...wallAt(0, 100, 0, 50), ...wallAt(0, 100, 0, 50, 50)], 0)).toEqual([[[0, 0], [100, 0]], [[0, 50], [100, 50]]]);
        expect(lines([...wallAt(0, 100, 0, 50), ...wallFrom([0, 100], [0, 0])], 0)).toEqual([[[0, 0], [100, 0]], [[0, 0], [0, 100]]]);
    });

    it('draws a wall from a foot just over the floor that rises a step or more from it', () => {
        const drawn = (bottom: number, top: number) => lines(wallAt(0, 100, bottom, top), 0).length;
        expect([drawn(6, 50), drawn(7, 50)]).toEqual([1, 0]);
        expect([drawn(-30, 12), drawn(-30, 11)]).toEqual([1, 0]);
    });

    it('finds the floor in the first or the second cell in front, and leaves out a post', () => {
        const without = (row: number) => new Map([...floorAt(0)].filter(([key]) => !Array.from({ length: 20 }, (_, i) => cellAt(i * CELL + 1, row * CELL + 1, CELL)).includes(key)));
        const walls = wallsOf(solid(wallAt(0, 100, 0, 50)));
        expect([1, 2].map(row => floorWalls(walls, without(row), CELL).length)).toEqual([1, 1]);
        expect(lines(wallAt(50, 52, 0, 50), 0)).toEqual([]);
    });

    it('joins walls end to end, and keeps a doorway between two open', () => {
        expect(lines([...wallAt(0, 50, 0, 50), ...wallAt(50, 100, 0, 50)], 0)).toEqual([[[0, 0], [100, 0]]]);
        /* one inside another leaves the longer whole */
        expect(lines([...wallAt(0, 100, 0, 50), ...wallAt(92, 96, 0, 50)], 0)).toEqual([[[0, 0], [100, 0]]]);
        const doorway = lines([...wallAt(0, 40, 0, 50), ...wallAt(60, 100, 0, 50)], 0);
        expect(doorway).toEqual([[[0, 0], [40, 0]], [[60, 0], [100, 0]]]);
    });

    it('draws a wall a fraction of a degree off another where it stands, not on the other line', () => {
        /* from (0, 0) to (50, 0), and rising 0.35 (0.4°) from (50, 0.35) to (100, 0.7): both round to
         * the same heading; far along, the second is a wall of its own */
        const FAR = 4000;
        const off = FAR * 0.007;
        const far: Triangle[] = [
            [p(FAR, 0, off), p(FAR + 100, 0, off + 0.7), p(FAR, 50, off)],
            [p(FAR + 100, 0, off + 0.7), p(FAR + 100, 50, off + 0.7), p(FAR, 50, off)],
        ];
        const floor = new Map([...floorAt(0)]);
        for (let x = FAR; x < FAR + 100; x += CELL) for (let z = 0; z < 60; z += CELL) floor.set(cellAt(x, z, CELL), 0);
        const drawn = floorWalls(wallsOf(solid([...wallAt(0, 100, 0, 50), ...far])), floor, CELL);
        expect(drawn).toHaveLength(2);
        const [a, b] = drawn[1] ?? [];
        expect([a?.[1], b?.[1]].map(z => Math.round((z ?? 0) * 10) / 10)).toEqual([off, off + 0.7]);
    });
});
