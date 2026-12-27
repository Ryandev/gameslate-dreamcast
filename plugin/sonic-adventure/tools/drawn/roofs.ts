import type { Triangle } from '../../../dreamcast/ninja.js';
import { cellAt, cellColumns, sideNeighbours, stackedLevels } from '../../../map/raster.js';
import { HEADROOM } from '../floors.js';

/*
 * The roofs in an act's ground. The game makes a roof solid, so it is ground like any other, and as
 * the highest it would be painted over the room the player walks in. A piece of ground (what can be
 * walked from a spot, a step or a slope at a time) is a roof when nothing the game places stands on
 * it and it lies close over ground where something does, on the same floor. Where things stand on
 * both, it's a real crossing and the higher is painted.
 */

/** The highest a ceiling is over its room, in world units (a character is about 10 tall): ground further up is another part of the climb. */
export const ROOM = 300;

/** A character steps up or down this far without leaving the ground they walk, in world units. */
const STEP = 12;
/** A cell's height is its middle's: a slope as steep as it is wide still runs on into the next. */
const SLOPE = 1.2;
/** What is placed on the ground may sit this far into it, or a cell's width where that's more. */
const SINK = 5;

export type Spot = readonly [number, number, number];

/** Each cell's levels, highest first, and the number of the piece each is part of. */
function piecesOf(levels: ReadonlyMap<number, readonly number[]>, cell: number): Map<number, number[]> {
    const step = Math.max(STEP, cell * SLOPE);
    const pieces = new Map([...levels].map(([key, ys]) => [key, ys.map(() => -1)] as const));
    let piece = 0;
    for (const [start, ofStart] of pieces)
        for (let first = 0; first < ofStart.length; first++) {
            if (ofStart[first] !== -1) continue;
            ofStart[first] = piece;
            const queue: Array<readonly [number, number]> = [[start, first]];
            for (let next = queue.pop(); next; next = queue.pop()) {
                const [key, level] = next;
                const y = levels.get(key)?.[level] ?? 0;
                for (const side of sideNeighbours(key)) {
                    const found = pieces.get(side);
                    if (!found) continue;
                    levels.get(side)?.forEach((h, i) => {
                        if (found[i] !== -1 || Math.abs(h - y) > step) return;
                        found[i] = piece;
                        queue.push([side, i]);
                    });
                }
            }
            piece++;
        }
    return pieces;
}

/** The ground's triangles that are roofs over where `spots` stand; `cuts` are the heights that part the act's floors. */
export function roofsOf(ground: readonly Triangle[], cell: number, spots: readonly Spot[], cuts: readonly number[]): ReadonlySet<Triangle> {
    const levels = stackedLevels(cellColumns(ground, cell), HEADROOM);
    const pieces = piecesOf(levels, cell);
    const sink = Math.max(SINK, cell);
    const floorOf = (y: number): number => cuts.filter(cut => y >= cut).length;
    const stoodOn = new Set<number>();
    const over = new Set<number>();
    for (const [x, y, z] of spots) {
        const key = cellAt(x, z, cell);
        const column = levels.get(key) ?? [];
        const own = column.findIndex(h => h <= y + sink);
        const under = column[own];
        if (under === undefined) continue;
        const piece = (i: number) => pieces.get(key)?.[i] ?? -1;
        stoodOn.add(piece(own));
        for (let i = 0; i < own; i++) {
            const roof = column[i] ?? Infinity;
            if (roof - under <= ROOM && floorOf(roof) === floorOf(under)) over.add(piece(i));
        }
    }
    const roofs = new Set([...over].filter(piece => !stoodOn.has(piece)));
    if (!roofs.size) return new Set();
    return new Set(
        ground.filter(([a, b, c]) => {
            const key = cellAt((a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3, cell);
            const y = (a.y + b.y + c.y) / 3;
            let best = -1;
            let off = Infinity;
            levels.get(key)?.forEach((h, i) => {
                if (Math.abs(h - y) >= off) return;
                off = Math.abs(h - y);
                best = pieces.get(key)?.[i] ?? -1;
            });
            return roofs.has(best);
        }),
    );
}
