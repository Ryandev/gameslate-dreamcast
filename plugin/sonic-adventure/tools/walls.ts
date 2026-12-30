import { extent } from '@mabelguide/sdk';
import { cellAt } from '../../map/raster.js';
import { SA_SURFACE, type LandPiece } from './lands.js';
import type { Triangle } from '../../dreamcast/ninja.js';

/*
 * An act's walls: the solid triangles that stand on edge or nearly, each a straight line seen from
 * above with the heights it spans, so a floor can draw the ones that rise from it.
 */

/** A wall leans less than this from upright, as a share of its normal's length (about 17°). */
const WALL_LEAN = 0.3;
/** A step lower than this, in world units, is a kerb the player runs over, not a wall. */
const MIN_RISE = 12;
/** A wall may start this far above the floor it stands on: its foot is often a skirting. */
const FOOT_GAP = 6;
/** How far in front of a wall its floor is looked for, in cells: the first cell can be cut by the wall. */
const IN_FRONT = [1.2, 2.2] as const;
/** Lines this close, in world units, along the same heading are one wall's (its two triangles). */
const SAME_LINE = 1;
const DEGREES = 180 / Math.PI;

/* how level a triangle lies: 1 facing straight up, -1 straight down, 0 on edge */
export const upness = ([a, b, c]: Triangle): number => {
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
    const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    return length > 0 ? ny / length : 0;
};

type Spot = [number, number];

/** A wall seen from above: its line, which side is its front, and the heights it spans. */
export interface Wall {
    readonly from: Spot;
    readonly to: Spot;
    /** level, of length 1, pointing to the side the player meets */
    readonly front: Spot;
    readonly bottom: number;
    readonly top: number;
}

export function wallsOf(land: readonly LandPiece[]): Wall[] {
    const walls: Wall[] = [];
    for (const t of land.filter(p => p.flags & SA_SURFACE.solid).flatMap(p => p.triangles)) {
        const [a, b, c] = t;
        const bottom = Math.min(a.y, b.y, c.y);
        const top = Math.max(a.y, b.y, c.y);
        if (top - bottom < MIN_RISE || Math.abs(upness(t)) >= WALL_LEAN) continue;
        const nx = (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y);
        const nz = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
        const length = Math.hypot(nx, nz);
        /* no area: upness is 0 for it too */
        if (length === 0) continue;
        const front: Spot = [nx / length, nz / length];
        /* along the wall, front to the left; the line runs through the triangle's middle */
        const [dx, dz] = [-front[1], front[0]];
        const mid = [(a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3] as const;
        const reach = extent(t.map(p => (p.x - mid[0]) * dx + (p.z - mid[1]) * dz), 'a triangle');
        const at = (k: number): Spot => [mid[0] + dx * k, mid[1] + dz * k];
        walls.push({ from: at(reach.min), to: at(reach.max), front, bottom, top });
    }
    return walls;
}

/** A stretch of a line: where along it, from and to. */
type Stretch = [number, number];

/** Walls along one line, seen from above. */
interface Line {
    readonly origin: Spot;
    readonly along: Spot;
    readonly stretches: Stretch[];
}
/* how far to a line's side a spot is */
const offLine = ({ origin, along }: Line, [x, z]: Spot): number => Math.abs((x - origin[0]) * -along[1] + (z - origin[1]) * along[0]);

/* the stretches as few as they can be, each overlap joined */
function joined(stretches: readonly Stretch[], slack: number): Stretch[] {
    const out: Stretch[] = [];
    for (const [from, to] of [...stretches].sort((p, q) => p[0] - q[0])) {
        const last = out[out.length - 1];
        if (last && from <= last[1] + slack) last[1] = Math.max(last[1], to);
        else out.push([from, to]);
    }
    return out;
}

/** The heights a wall may rise from, by cell: a floor's one, or every one an open act has there. */
type Standing = ReadonlyMap<number, number | readonly number[]>;

/* the parts of a wall (as shares of its length) that rise from the ground in front of them */
function onFloor(wall: Wall, floor: Standing, cell: number): Stretch[] {
    const [x, z] = wall.from;
    const [dx, dz] = [wall.to[0] - x, wall.to[1] - z];
    const pieces = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (2 * cell)));
    const out: Stretch[] = [];
    for (let i = 0; i < pieces; i++) {
        const mid = (i + 0.5) / pieces;
        const rises = IN_FRONT.some(cells => {
            const ys = floor.get(cellAt(x + dx * mid + wall.front[0] * cell * cells, z + dz * mid + wall.front[1] * cell * cells, cell)) ?? [];
            return [ys].flat().some(y => wall.bottom <= y + FOOT_GAP && wall.top >= y + MIN_RISE);
        });
        if (rises) out.push([i / pieces, (i + 1) / pieces]);
    }
    return out;
}

const lengthOf = (wall: Wall): number => Math.hypot(wall.to[0] - wall.from[0], wall.to[1] - wall.from[1]);
/* shorter than half a cell: a post's side, a speck on the map */
const isSpeck = (wall: Wall, cell: number): boolean => lengthOf(wall) < cell / 2;

/** A stretch of a wall that rises from the ground, with the heights the wall spans. */
export type WallPart = Omit<Wall, 'front'>;

/** The stretches of walls that rise from the ground (its cells' heights), each with its own wall's
 * heights: not joined along a line, since a wall running down a hill is near the player only where
 * it is at their height. */
export function wallParts(walls: readonly Wall[], ground: Standing, cell: number): WallPart[] {
    return walls
        .filter(wall => !isSpeck(wall, cell))
        .flatMap(wall => {
            const at = (k: number): Spot => [wall.from[0] + (wall.to[0] - wall.from[0]) * k, wall.from[1] + (wall.to[1] - wall.from[1]) * k];
            return joined(onFloor(wall, ground, cell), 0).map(([from, to]) => ({ from: at(from), to: at(to), bottom: wall.bottom, top: wall.top }));
        });
}

/** The walls that rise from a floor (its cells' heights), as lines seen from above: a wall's
 * triangles, and walls end to end, drawn once. */
export function floorWalls(walls: readonly Wall[], floor: ReadonlyMap<number, number>, cell: number): Array<[Spot, Spot]> {
    const lines = new Map<string, Line[]>();
    for (const wall of walls) {
        const length = lengthOf(wall);
        if (isSpeck(wall, cell)) continue;
        const parts = onFloor(wall, floor, cell);
        if (!parts.length) continue;
        let [dx, dz] = [(wall.to[0] - wall.from[0]) / length, (wall.to[1] - wall.from[1]) / length];
        /* one direction for both ways along a line */
        if (dx < -1e-6 || (Math.abs(dx) <= 1e-6 && dz < 0)) [dx, dz] = [-dx, -dz];
        const across = wall.from[0] * -dz + wall.from[1] * dx;
        const key = `${Math.round(Math.atan2(dz, dx) * DEGREES)}|${Math.round(across / SAME_LINE)}`;
        const alike = lines.get(key) ?? [];
        lines.set(key, alike);
        /* a heading a fraction of a degree off can share the key and be another line, far along it */
        let line = alike.find(l => offLine(l, wall.from) <= SAME_LINE && offLine(l, wall.to) <= SAME_LINE);
        if (!line) alike.push((line = { origin: wall.from, along: [dx, dz], stretches: [] }));
        const { origin, along, stretches } = line;
        const place = ([x, z]: Spot) => (x - origin[0]) * along[0] + (z - origin[1]) * along[1];
        const [start, end] = [place(wall.from), place(wall.to)];
        for (const [from, to] of parts) {
            const [a, b] = [start + (end - start) * from, start + (end - start) * to];
            stretches.push([Math.min(a, b), Math.max(a, b)]);
        }
    }
    return [...lines.values()].flat().flatMap(({ origin, along, stretches }) => {
        const at = (k: number): Spot => [origin[0] + along[0] * k, origin[1] + along[1] * k];
        return joined(stretches, SAME_LINE).map(([from, to]): [Spot, Spot] => [at(from), at(to)]);
    });
}
