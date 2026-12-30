import { extent, type FloorplanLayer } from '@mabelguide/sdk';
import { drawing, linesPath } from '../../map/drawing.js';
import { cellAt, cellColumns, cellLoops, sideNeighbours, stackedLevels } from '../../map/raster.js';
import { heightsOf } from './heights.js';
import type { LandPiece } from './lands.js';
import { asGround, bandsByRank, clipBelow, despeckle, edge, edgeLines, fillPinholes, filledLayer, frameOf, GROUND_SHADES, groundEdges, groundOf, medianHeight, SHADED_EDGE, SHADED_EDGE_WIDTH, waterLayer, type ActMap } from './maps.js';
import { floorWalls, wallParts, wallsOf } from './walls.js';

/*
 * An indoor act whose floors stack, as a drawing a floor: the floor itself in light slate with its
 * walls in white, the floors below it dark, those above it only a thin outline (the maintainer's
 * pick, 2026-12-23). Which acts have floors is this table; where one floor ends and the next
 * starts is found in the act's own ground, on the player's PC.
 */

/** The acts drawn floor by floor: indoors, with rooms above rooms. An act that climbs in the open
 * (Speed Highway's roads, Windy Valley's tornado, Sky Deck's decks) stays one drawing. */
export const SA_FLOOR_ACTS: ReadonlyMap<number, readonly number[]> = new Map([
    [3 /* Twinkle Park: the castle */, [1]],
    [8 /* Ice Cap: the ice cave, and Big's */, [1, 3]],
    [9 /* Casinopolis */, [0, 1, 2]],
    [10 /* Final Egg */, [1, 2]],
    [12 /* Hot Shelter */, [0, 1, 2]],
    [24 /* E-101 Beta */, [0]],
    [26 /* Station Square: the station, its platforms over the hall */, [1]],
    [29 /* the Egg Carrier's outside, its decks */, [0, 1, 2, 5]],
    [32 /* the Egg Carrier's inside */, [0, 1, 4, 5]],
    [33 /* Mystic Ruins: the Final Egg base */, [3]],
]);
export const hasFloors = (stage: number, act: number): boolean => SA_FLOOR_ACTS.get(stage)?.includes(act) ?? false;

/** Two heights at a spot closer than this, in world units, are one floor: less than a character's
 * headroom. */
export const HEADROOM = 25;
/** A stack smaller than this, in cells, is a prop or a seam. */
const MIN_STACK_CELLS = 40;
const MAX_FLOORS = 4;
/** Floors are parted this far from any ground where they can be: under the upper floor, so a jump
 * from the lower one stays on it. */
const CLEARANCE = 20;
/** What ground within CLEARANCE of a cut costs it, against the stacked spots it parts: a slope or a
 * floor cut through is worse than a stack left together. */
const CUT_GROUND_COST = 1.5;
/** A cut parts at least this share of the act's stacks, and leaves this share of its ground on
 * each floor: tops of props aren't a floor. */
const MIN_PARTED = 0.08;
const MIN_FLOOR_SHARE = 0.08;
/** How far below an act's lowest ground its lowest floor reaches; past it no floor holds the
 * player, and the core shows the first in priority, the lowest too. */
const FALL_SLACK = 500;
/** How far above its highest ground the top floor reaches: past any flight. */
const FLIGHT_SLACK = 100_000;
/** A pin may sit this far into its floor, or a cell's width where that's more: a cell's height is
 * its middle's, and a slope is lower at its foot. */
const PIN_SINK = 5;

export const FLOOR_SHADES = GROUND_SHADES.slice(-2);
/** The floors below the shown one. */
export const BELOW = '#262b3a';
const BELOW_EDGE = '#4a5169';
/** The outline of the floors above it, where nothing is under them. */
export const ABOVE = '#59617c';
const FLOOR_EDGE = '#9aa3b8';
const EDGE_WIDTH = 0.9;
export const WALL = '#ffffff';
const WALL_WIDTH = 2;

type Columns = ReadonlyMap<number, readonly number[]>;

/* neighbouring heights at the spots where floors stack, props' tops and seams left out */
function stackedPairs(columns: Columns): Array<[number, number]> {
    const pairs: Array<[number, number]> = [];
    const seen = new Set<number>();
    const stacked = (key: number) => (columns.get(key)?.length ?? 0) > 1;
    for (const start of columns.keys()) {
        if (seen.has(start) || !stacked(start)) continue;
        const piece = [start];
        seen.add(start);
        for (let k = 0; k < piece.length; k++) {
            for (const n of sideNeighbours(piece[k] ?? start)) {
                if (seen.has(n) || !stacked(n)) continue;
                seen.add(n);
                piece.push(n);
            }
        }
        if (piece.length < MIN_STACK_CELLS) continue;
        for (const key of piece) {
            const ys = columns.get(key) ?? [];
            ys.slice(1).forEach((low, i) => pairs.push([low, ys[i] ?? low]));
        }
    }
    return pairs;
}

/* per whole unit of height from `low`, how many values lie below it */
function countBelow(values: Iterable<number>, low: number, size: number): number[] {
    const counts = Array.from({ length: size + 1 }, () => 0);
    for (const v of values) {
        const i = Math.floor(v - low) + 1;
        counts[i] = (counts[i] ?? 0) + 1;
    }
    for (let i = 1; i < counts.length; i++) counts[i] = (counts[i] ?? 0) + (counts[i - 1] ?? 0);
    return counts;
}

/** The heights that part an act's floors, lowest first: each the one that parts the most stacked
 * spots still together for the least ground cut through, as close under the upper floor as
 * CLEARANCE allows. None where nothing stacks. */
export function floorCuts(columns: Columns): number[] {
    const heights = [...columns.values()].flat();
    let pairs = stackedPairs(columns);
    const stacks = pairs.length;
    if (!stacks) return [];
    const { min, max } = extent(heights, "an act's ground");
    const low = Math.floor(min);
    const size = Math.ceil(max) - low + 1;
    const below = countBelow(heights, low, size);
    const groundBelow = (i: number) => below[Math.max(0, Math.min(size, i))] ?? 0;
    const enough = MIN_FLOOR_SHARE * heights.length;
    const cuts: number[] = [];
    while (cuts.length < MAX_FLOORS - 1) {
        /* a cut at i parts a pair whose lower height is below it and whose upper isn't */
        const lower = countBelow(pairs.map(p => p[0]), low, size);
        const upper = countBelow(pairs.map(p => p[1]), low, size);
        let best: { at: number; score: number; parted: number } | undefined;
        for (let i = 1; i < size; i++) {
            const parted = ((lower[i] ?? 0) - (upper[i] ?? 0)) / stacks;
            if (parted < MIN_PARTED) continue;
            const edges = [0, ...cuts, i, size].sort((a, b) => a - b);
            if (edges.some((e, k) => k > 0 && groundBelow(e) - groundBelow(edges[k - 1] ?? 0) < enough)) continue;
            const cutThrough = (groundBelow(i + CLEARANCE) - groundBelow(i - CLEARANCE)) / heights.length;
            const score = parted - CUT_GROUND_COST * cutThrough;
            if (score > 0 && (!best || score >= best.score)) best = { at: i, score, parted };
        }
        if (!best) break;
        const cut = best.at + low;
        cuts.push(best.at);
        pairs = pairs.filter(([l, u]) => !(l < cut && u >= cut));
    }
    return cuts.map(i => i + low).sort((a, b) => a - b);
}

/** One floor of an act. */
export interface ActFloor {
    /** "1F", from the act's lowest */
    readonly name: string;
    readonly map: ActMap;
    /** the heights it runs between, its end floors with room for a jump or a fall */
    readonly yRange: [number, number];
}

export interface ActFloors {
    /** the lowest first, two or more */
    readonly floors: readonly ActFloor[];
    /** which of them something at a point is on: the floor of the ground under it, since a thing
     * can float over its floor */
    floorAt(world: readonly [number, number, number]): number;
}

/** What each floor of an act draws, by cell: the ground on it, and the ground below it. */
function split(columns: Columns, [from, to]: readonly [number, number]) {
    const own = new Map<number, number>();
    const below = new Set<number>();
    for (const [key, ys] of columns) {
        const y = ys.find(h => h >= from && h < to);
        if (y !== undefined) own.set(key, y);
        else if (ys.some(h => h < from)) below.add(key);
    }
    return { own: fillPinholes(own), below };
}

/** An act's floors, each drawn in the act's one frame; undefined for an act whose ground doesn't
 * stack. */
export function actFloors(land: readonly LandPiece[]): ActFloors | undefined {
    const ground = groundOf(land);
    const frame = frameOf(ground);
    if (!frame) return undefined;
    const { affine, cell } = frame;
    const heights = cellColumns(ground, cell);
    const columns = stackedLevels(heights, HEADROOM);
    const cuts = floorCuts(columns);
    if (!cuts.length) return undefined;
    const walls = wallsOf(land);
    const { min, max } = extent([...columns.values()].flat(), "an act's ground");
    const ends = [Math.floor(min) - FALL_SLACK, Math.ceil(max) + FLIGHT_SLACK] as const;
    const edges = [ends[0], ...cuts, ends[1]];
    const loops = (cells: ReadonlySet<number>) => cellLoops(new Set(cells), cell);
    const floors = edges.slice(1).map((to, i): ActFloor => {
        const range: [number, number] = [edges[i] ?? ends[0], to];
        const { own, below } = split(columns, range);
        const refY = medianHeight(own.values());
        if (refY === undefined) throw new Error(`no ground between heights ${range.join(' and ')}`);
        const lines = floorWalls(walls, own, cell);
        /* the floor and those below it */
        const shown = clipBelow(ground, to);
        const over = ground.filter(t => t.some(p => p.y >= to));
        const layers: FloorplanLayer[] = [
            ...waterLayer(land, frame, to),
            ...edgeLines(affine, groundEdges(over, cell, shown), ABOVE, EDGE_WIDTH),
            ...edgeLines(affine, groundEdges(shown, cell), SHADED_EDGE, SHADED_EDGE_WIDTH),
            ...asGround(filledLayer(affine, loops(below), BELOW)),
            ...asGround(edge(affine, loops(below), BELOW_EDGE, EDGE_WIDTH)),
            ...despeckle(bandsByRank(own, FLOOR_SHADES.length)).flatMap((cells, k) => asGround(filledLayer(affine, loops(cells), FLOOR_SHADES[k] ?? BELOW))),
            ...asGround(edge(affine, loops(new Set(own.keys())), FLOOR_EDGE, EDGE_WIDTH)),
            ...(lines.length ? [{ stroke: WALL, strokeWidth: WALL_WIDTH, lineCap: 'round' as const, paths: [linesPath(affine, lines)], walls: true as const }] : []),
        ];
        /* the floors above are left out of the heights: they stay an outline, and never hide the
         * player */
        const heights = heightsOf(affine, shown, wallParts(walls, own, cell));
        return { name: `${i + 1}F`, map: { affine, drawing: { ...drawing(layers), heights }, refY }, yRange: range };
    });
    const sink = Math.max(PIN_SINK, cell);
    const floorAt = ([x, y, z]: readonly [number, number, number]) => {
        const standing = heights.get(cellAt(x, z, cell))?.find(h => h <= y + sink) ?? y;
        return cuts.filter(cut => standing >= cut).length;
    };
    return { floors, floorAt };
}
