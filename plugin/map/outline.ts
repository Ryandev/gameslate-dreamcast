import { cellAt, cellKey, type Point, type Triangle } from './raster.js';

/*
 * The outline of floors seen from above, from their triangles' own edges: exact where a grid's
 * outline is a staircase. An edge is drawn where nothing lies just past it, at any height.
 */

/** The coarse grid's squares, in steps: a few triangles in each. */
const BUCKET_STEPS = 2;

export type Segment = readonly [Point, Point];

/** Whether a spot, seen from above, is on any of the triangles, found through a coarse grid. */
function coverOf(tris: readonly Triangle[], bucket: number): (x: number, z: number) => boolean {
    const buckets = new Map<number, Triangle[]>();
    const at = (n: number) => Math.floor(n / bucket);
    for (const t of tris) {
        const [a, b, c] = t;
        const [i1, j0, j1] = [at(Math.max(a.x, b.x, c.x)), at(Math.min(a.z, b.z, c.z)), at(Math.max(a.z, b.z, c.z))];
        for (let i = at(Math.min(a.x, b.x, c.x)); i <= i1; i++) {
            for (let j = j0; j <= j1; j++) {
                const key = cellKey(i, j);
                const list = buckets.get(key);
                if (list) list.push(t);
                else buckets.set(key, [t]);
            }
        }
    }
    return (x, z) => buckets.get(cellAt(x, z, bucket))?.some(t => holds(t, x, z)) ?? false;
}

function holds([a, b, c]: Triangle, x: number, z: number): boolean {
    const w0 = (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x);
    const w1 = (c.x - b.x) * (z - b.z) - (c.z - b.z) * (x - b.x);
    const w2 = (a.x - c.x) * (z - c.z) - (a.z - c.z) * (x - c.x);
    return (w0 >= 0 && w1 >= 0 && w2 >= 0) || (w0 <= 0 && w1 <= 0 && w2 <= 0);
}

/** The edges of floors with nothing past them. An edge is looked at in stretches of about `step`,
 * and `past` it by that much: a crack narrower than that between two floors is no edge. Those over
 * `hidden` floors are left out. */
export function outlineOf(tris: readonly Triangle[], { step, past, hidden = [] }: { step: number; past: number; hidden?: readonly Triangle[] }): Segment[] {
    const covered = coverOf(tris, step * BUCKET_STEPS);
    const isHidden = coverOf(hidden, step * BUCKET_STEPS);
    const out: Segment[] = [];
    for (const [a, b, c] of tris) {
        const area = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
        if (area === 0) continue;
        const outwards = Math.sign(area);
        for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
            const [dx, dz] = [q.x - p.x, q.z - p.z];
            const length = Math.hypot(dx, dz);
            if (length === 0) continue;
            const [nx, nz] = [(dz / length) * outwards * past, (-dx / length) * outwards * past];
            const at = (k: number): Point => [p.x + dx * k, p.z + dz * k];
            const n = Math.ceil(length / step);
            let from: number | undefined;
            for (let i = 0; i <= n; i++) {
                const [x, z] = at((i + 0.5) / n);
                const open = i < n && !covered(x + nx, z + nz) && !isHidden(x, z);
                if (open) from ??= i;
                else if (from !== undefined) {
                    out.push([at(from / n), at(i / n)]);
                    from = undefined;
                }
            }
        }
    }
    return out;
}
