import type { Vec3 } from '../dreamcast/ninja.js';

/*
 * Floors drawn as squares of a grid aligned to world 0: cell (i, j) covers x from i·g to (i+1)·g
 * and z from j·g to (j+1)·g, and is filled when its centre is inside a floor triangle (edges
 * included). A set of cells is outlined by its boundary loops, along the cell edges. Copied from
 * gameslate-gamecube's plugin/wind-waker/tools/raster.ts, itself adapted from
 * gameslate-shipofharkinian's plugin/zelda/tools/map/raster.ts (this project's own MIT code).
 */

/* (i, j) packed into one number, exact while SPAN² stays under 2^53: ±2^25 cells reach past the
 * sea's ±350000 units even on a 1-unit grid. A cell outside is refused (addTriangleCells), never
 * wrapped into another column. */
const OFFSET = 2 ** 25;
const SPAN = 2 * OFFSET;
export const cellKey = (i: number, j: number): number => (i + OFFSET) * SPAN + (j + OFFSET);
const cellOf = (key: number): [number, number] => [Math.floor(key / SPAN) - OFFSET, (key % SPAN) - OFFSET];
const inGrid = (n: number): boolean => Number.isFinite(n) && Math.abs(n) < OFFSET - 1;

export type Cells = Set<number>;
export type Point = [number, number];
/** A closed outline in world (x, z), its last point joining its first. */
export type Loop = Point[];
export type Triangle = readonly [Vec3, Vec3, Vec3];

/** The grid size for floors spanning this much: about `across` cells along the longer side. */
export const gridSize = (spanX: number, spanZ: number, across: number): number =>
    Math.max(1, Math.round(Math.max(spanX, spanZ) / across));

export function addTriangleCells([a, b, c]: Triangle, g: number, out: Cells): void {
    const d = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
    if (d === 0) return;
    const i0 = Math.floor(Math.min(a.x, b.x, c.x) / g - 0.5);
    const i1 = Math.ceil(Math.max(a.x, b.x, c.x) / g - 0.5);
    const j0 = Math.floor(Math.min(a.z, b.z, c.z) / g - 0.5);
    const j1 = Math.ceil(Math.max(a.z, b.z, c.z) / g - 0.5);
    if (![i0, i1, j0, j1].every(inGrid))
        throw new Error(`a triangle at cells ${i0}..${i1}, ${j0}..${j1} is outside a ${g}-unit grid`);
    for (let i = i0; i <= i1; i++) {
        const px = (i + 0.5) * g;
        for (let j = j0; j <= j1; j++) {
            const pz = (j + 0.5) * g;
            const w0 = (b.x - a.x) * (pz - a.z) - (b.z - a.z) * (px - a.x);
            const w1 = (c.x - b.x) * (pz - b.z) - (c.z - b.z) * (px - b.x);
            const w2 = (a.x - c.x) * (pz - c.z) - (a.z - c.z) * (px - c.x);
            if ((w0 >= 0 && w1 >= 0 && w2 >= 0) || (w0 <= 0 && w1 <= 0 && w2 <= 0)) {
                out.add(cellKey(i, j));
            }
        }
    }
}

export function trianglesToCells(tris: readonly Triangle[], g: number): Cells {
    const out: Cells = new Set();
    for (const t of tris) addTriangleCells(t, g, out);
    return out;
}

/* each cell side facing an empty cell, as a corner-to-corner edge with the cell on its left */
const SIDES: ReadonlyArray<[number, number, [number, number], [number, number]]> = [
    [0, -1, [0, 0], [1, 0]],
    [1, 0, [1, 0], [1, 1]],
    [0, 1, [1, 1], [0, 1]],
    [-1, 0, [0, 1], [0, 0]],
];

function boundaryEdges(cells: Cells): Map<number, number[]> {
    const from = new Map<number, number[]>();
    for (const key of cells) {
        const [i, j] = cellOf(key);
        for (const [di, dj, [ai, aj], [bi, bj]] of SIDES) {
            if (cells.has(cellKey(i + di, j + dj))) continue;
            const start = cellKey(i + ai, j + aj);
            const end = cellKey(i + bi, j + bj);
            const list = from.get(start);
            if (list) list.push(end);
            else from.set(start, [end]);
        }
    }
    return from;
}

/* corners where the outline turns; straight runs keep only their ends */
function corners(keys: readonly number[]): Array<[number, number]> {
    const pts = keys.map(cellOf);
    return pts.filter((p, n) => {
        const prev = pts[(n - 1 + pts.length) % pts.length];
        const next = pts[(n + 1) % pts.length];
        if (!prev || !next) return true;
        return (p[0] - prev[0]) * (next[1] - p[1]) !== (p[1] - prev[1]) * (next[0] - p[0]);
    });
}

/**
 * The outlines of a set of cells in world units: outer edges and holes alike, so an even-odd
 * fill draws the cells exactly.
 */
export function cellLoops(cells: Cells, g: number): Loop[] {
    const from = boundaryEdges(cells);
    const loops: Loop[] = [];
    for (const [start, ends] of from) {
        while (ends.length) {
            const keys = [start];
            let at = ends.pop();
            while (at !== undefined && at !== start) {
                keys.push(at);
                at = from.get(at)?.pop();
            }
            if (at === undefined) throw new Error('a cell outline did not close');
            loops.push(corners(keys).map(([i, j]) => [i * g, j * g]));
        }
    }
    return loops;
}

/* each cell a triangle covers (as `addTriangleCells` fills them), with its height at the centre */
function eachCellHeight(tris: readonly Triangle[], g: number, visit: (key: number, y: number) => void): void {
    for (const [a, b, c] of tris) {
        const d = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
        if (d === 0) continue;
        const i0 = Math.floor(Math.min(a.x, b.x, c.x) / g - 0.5);
        const i1 = Math.ceil(Math.max(a.x, b.x, c.x) / g - 0.5);
        const j0 = Math.floor(Math.min(a.z, b.z, c.z) / g - 0.5);
        const j1 = Math.ceil(Math.max(a.z, b.z, c.z) / g - 0.5);
        if (![i0, i1, j0, j1].every(inGrid))
            throw new Error(`a triangle at cells ${i0}..${i1}, ${j0}..${j1} is outside a ${g}-unit grid`);
        for (let i = i0; i <= i1; i++) {
            const px = (i + 0.5) * g;
            for (let j = j0; j <= j1; j++) {
                const pz = (j + 0.5) * g;
                /* barycentric weights of the centre: all of one sign inside (edges included) */
                const wb = ((px - a.x) * (c.z - a.z) - (c.x - a.x) * (pz - a.z)) / d;
                const wc = ((b.x - a.x) * (pz - a.z) - (px - a.x) * (b.z - a.z)) / d;
                const wa = 1 - wb - wc;
                if (wa < 0 || wb < 0 || wc < 0) continue;
                visit(cellKey(i, j), wa * a.y + wb * b.y + wc * c.y);
            }
        }
    }
}

/**
 * Each cell a triangle covers, with the highest height a triangle has at its centre: the ground
 * seen from above.
 */
export function cellTops(tris: readonly Triangle[], g: number): Map<number, number> {
    const tops = new Map<number, number>();
    eachCellHeight(tris, g, (key, y) => {
        const top = tops.get(key);
        if (top === undefined || y > top) tops.set(key, y);
    });
    return tops;
}

/** Each cell a triangle covers, with every height a triangle has at its centre, highest first. */
export function cellColumns(tris: readonly Triangle[], g: number): Map<number, number[]> {
    const columns = new Map<number, number[]>();
    eachCellHeight(tris, g, (key, y) => {
        const column = columns.get(key);
        if (column) column.push(y);
        else columns.set(key, [y]);
    });
    for (const ys of columns.values()) ys.sort((a, b) => b - a);
    return columns;
}

/** Columns of heights, those closer than `apart` below another counted as that one: the floors
 * stacked at each spot. */
export function stackedLevels(columns: ReadonlyMap<number, readonly number[]>, apart: number): Map<number, number[]> {
    const stacked = new Map<number, number[]>();
    for (const [key, ys] of columns) {
        const levels: number[] = [];
        for (const y of ys) {
            if ((levels[levels.length - 1] ?? Infinity) - y >= apart) levels.push(y);
        }
        stacked.set(key, levels);
    }
    return stacked;
}

/** The cell a point is in. */
export const cellAt = (x: number, z: number, g: number): number => cellKey(Math.floor(x / g), Math.floor(z / g));

/** The four cells sharing a side with a cell. */
export function sideNeighbours(key: number): [number, number, number, number] {
    const [i, j] = cellOf(key);
    return [cellKey(i + 1, j), cellKey(i - 1, j), cellKey(i, j + 1), cellKey(i, j - 1)];
}
