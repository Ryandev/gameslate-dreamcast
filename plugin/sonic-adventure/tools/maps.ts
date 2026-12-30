import type { FloorplanDrawingOutput, FloorplanLayer, LocationMeta, MapLandmark, MapLayer } from '@mabelguide/sdk';
import type { Triangle } from '../../dreamcast/ninja.js';
import { affineMatrix, calibration, computeAffine, drawing, linesPath, loopsPath, VIEW_H, VIEW_W, type Affine, type Extent } from '../../map/drawing.js';
import { outlineOf, type Segment } from '../../map/outline.js';
import { cellColumns, cellLoops, gridSize, sideNeighbours, trianglesToCells, type Loop } from '../../map/raster.js';
import { heightsOf } from './heights.js';
import { SA_SURFACE, type LandPiece } from './lands.js';
import { upness, wallParts, wallsOf } from './walls.js';

/*
 * An act's map, from its land: the ground the player can stand on, seen from above (the highest
 * floor in each cell of a grid), in four shades by height, with water under it. A land entry is
 * ground when the game collides with it (world.h's WORLD_SOLID); of its triangles, those
 * facing up more than sideways are floors (a ceiling faces down; a wall or a loop's side seen from
 * above is a line).
 */

/** Grid cells along an act's longer side: Sonic's stages run for kilometres along roads a few
 * metres wide, so finer than a Zelda room's 160. */
const CELLS_ACROSS = 400;
/** The smallest span a map frames, in world units: a boss arena still gets room around it. */
const MIN_SPAN = 600;
/** A floor's normal is at least this far from level, as a share of its length (60°). */
const FLOOR_UP = 0.5;
/** The height shades, lowest first: rank, not range, so one deep pit doesn't flatten the rest. */
/** The height shades, lowest first, in slate so blue keeps meaning water; each keeps the player
 * marker's white edge at 3:1 or more (the UI review of 2026-12-20). */
export const GROUND_SHADES = ['#30343f', '#454b5a', '#5f6678', '#7d8496'] as const;
/** The ground's outer edge, where the player falls off: the one bright line. */
export const GROUND_EDGE = '#dfe8fa';
/** Between two heights, a step or a slope: a quiet line, the fills already differ. */
export const BAND_EDGE = '#6e7586';
const BAND_EDGE_WIDTH = 0.75;
const GROUND_EDGE_WIDTH = 1.5;
/** The ground's outline where the ground is shaded by height: it keeps the darkest ground apart from
 * the page, and is no wall, so it isn't white. Drawn under the ground, which covers its inner half. */
export const SHADED_EDGE = '#6e7586';
export const SHADED_EDGE_WIDTH = 2;
/** How far past an edge the ground must go on for it to be no edge, in cells. */
const PAST_EDGE_CELLS = 1 / 8;
/** Water's fill, unedged: the ground's edge draws the shore, and a sea clipped to the frame would
 * draw the frame. */
export const WATER = '#1b4f8c';
/** A piece of a height band smaller than this, in cells, is a seam or a decal, not a place: 24
 * cells is a staircase a few pixels across along a diagonal seam, a hair of a 400-cell act. */
const MIN_PIECE_CELLS = 24;
/** A hole in the ground smaller than this is a crack or a grate; larger may be a pit. */
const MIN_HOLE_CELLS = 9;
const HYSTERESIS_MS = 500;
/** The player's yaw (task_work.ang.y, 0x10000 a turn) faces along (cos, sin) in (x, z), found
 * from the attract run's movement (README, Verification); the map draws +x right and +z down, so
 * yaw 0 is screen east (90°) and a larger yaw turns clockwise. */
export const HEADING_OFFSET_DEG = 90;
export const HEADING_SIGN = 1;

const isFloor = (t: Triangle): boolean => upness(t) >= FLOOR_UP;
const isLevel = (t: Triangle): boolean => Math.abs(upness(t)) >= FLOOR_UP;

/** The floor triangles of an act's land: solid entries' triangles whose front faces up. One
 * facing down is a ceiling: the game pushes the player to a triangle's front, so nobody stands on
 * its back (polygon.c's sweep). */
export const groundOf = (land: readonly LandPiece[]): Triangle[] =>
    land.filter(p => p.flags & SA_SURFACE.solid).flatMap(p => p.triangles.filter(isFloor));

/** Water's triangles: entries the game swims the player in. */
export const waterOf = (land: readonly LandPiece[]): Triangle[] =>
    land.filter(p => p.flags & SA_SURFACE.water && !(p.flags & SA_SURFACE.solid)).flatMap(p => p.triangles.filter(isLevel));

type Point = Triangle[number];

/* a convex polygon as triangles */
function fan([first, ...rest]: readonly Point[]): Triangle[] {
    if (!first) return [];
    return rest.slice(1).flatMap((c, k): Triangle[] => {
        const b = rest[k];
        return b ? [[first, b, c]] : [];
    });
}

/* the polygon's part on the kept side of one edge of the frame (Sutherland-Hodgman) */
function clipEdge(poly: readonly Point[], inside: (p: Point) => boolean, cross: (p: Point, q: Point) => Point): Point[] {
    const out: Point[] = [];
    poly.forEach((p, i) => {
        const q = poly[(i + 1) % poly.length] ?? p;
        if (inside(p)) out.push(p);
        if (inside(p) !== inside(q)) out.push(cross(p, q));
    });
    return out;
}

const along = (p: Point, q: Point, t: number): Point => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t });
/** The triangles' parts under a height: a floor's ramp up to the next is cut where that starts, and
 * ground just at it is the next's. */
export function clipBelow(tris: readonly Triangle[], top: number): Triangle[] {
    return tris.filter(t => t.some(p => p.y < top)).flatMap(t => fan(clipEdge(t, p => p.y <= top, (p, q) => along(p, q, (top - p.y) / (q.y - p.y)))));
}

const atX = (x: number) => (p: Point, q: Point) => along(p, q, (x - p.x) / (q.x - p.x));
const atZ = (z: number) => (p: Point, q: Point) => along(p, q, (z - p.z) / (q.z - p.z));

/** The triangles' parts within the frame: a sea that runs for miles past the stage is drawn only
 * where the stage is, and rasters in the stage's cells, not the sea's. */
export function clipToExtent(tris: readonly Triangle[], e: Extent): Triangle[] {
    return tris.flatMap(t => {
        let poly: Point[] = [...t];
        poly = clipEdge(poly, p => p.x >= e.xMin, atX(e.xMin));
        poly = clipEdge(poly, p => p.x <= e.xMax, atX(e.xMax));
        poly = clipEdge(poly, p => p.z >= e.zMin, atZ(e.zMin));
        poly = clipEdge(poly, p => p.z <= e.zMax, atZ(e.zMax));
        return fan(poly);
    });
}

function extentOf(tris: readonly Triangle[]): Extent | undefined {
    let e: Extent | undefined;
    for (const t of tris) {
        for (const p of t) {
            if (!e) e = { xMin: p.x, xMax: p.x, zMin: p.z, zMax: p.z };
            e.xMin = Math.min(e.xMin, p.x);
            e.xMax = Math.max(e.xMax, p.x);
            e.zMin = Math.min(e.zMin, p.z);
            e.zMax = Math.max(e.zMax, p.z);
        }
    }
    return e;
}

/** How far either side of a band's even split, as a share of the cells, its edge may move to sit
 * in a step between heights: a gentle slope split mid-way speckles the map. */
const BAND_SLACK = 0.1;

/** The ground with its small holes filled: empty cells walled in by ground on every side, in
 * pieces under MIN_HOLE_CELLS (cracks between floors' triangles, a drain's grate), at the lowest
 * height around them. */
export function fillPinholes(tops: ReadonlyMap<number, number>): Map<number, number> {
    const out = new Map(tops);
    const tried = new Set<number>();
    for (const key of tops.keys()) {
        for (const start of sideNeighbours(key)) {
            if (tops.has(start) || tried.has(start)) continue;
            /* flood the empty cells from here until the hole is too big to be one */
            const hole = [start];
            const seen = new Set([start]);
            let low = Infinity;
            for (let k = 0; k < hole.length && hole.length < MIN_HOLE_CELLS; k++) {
                for (const n of sideNeighbours(hole[k] ?? start)) {
                    const y = tops.get(n);
                    if (y !== undefined) low = Math.min(low, y);
                    else if (!seen.has(n)) {
                        seen.add(n);
                        hole.push(n);
                    }
                }
            }
            seen.forEach(c => tried.add(c));
            if (hole.length < MIN_HOLE_CELLS) for (const c of hole) out.set(c, low);
        }
    }
    return out;
}

/** One band's connected pieces (cells joined by a side). */
function pieces(cells: ReadonlySet<number>): number[][] {
    const seen = new Set<number>();
    const out: number[][] = [];
    for (const start of cells) {
        if (seen.has(start)) continue;
        const piece = [start];
        seen.add(start);
        for (let k = 0; k < piece.length; k++) {
            for (const n of sideNeighbours(piece[k] ?? start)) {
                if (cells.has(n) && !seen.has(n)) {
                    seen.add(n);
                    piece.push(n);
                }
            }
        }
        out.push(piece);
    }
    return out;
}

/** Bands with each small piece (under MIN_PIECE_CELLS) moved into the band around it most: a
 * floor's decals and seams, a hair above or below it, speckle the map otherwise. A piece with no
 * other band beside it stays. */
export function despeckle(bands: ReadonlyArray<ReadonlySet<number>>): Array<Set<number>> {
    const out = bands.map(cells => new Set(cells));
    const bandOf = new Map<number, number>();
    out.forEach((cells, b) => cells.forEach(k => bandOf.set(k, b)));
    out.forEach((cells, own) => {
        for (const piece of pieces(cells)) {
            if (piece.length >= MIN_PIECE_CELLS) continue;
            const around = new Map<number, number>();
            for (const key of piece) {
                for (const n of sideNeighbours(key)) {
                    const b = bandOf.get(n);
                    if (b !== undefined && b !== own) around.set(b, (around.get(b) ?? 0) + 1);
                }
            }
            const [major] = [...around].sort((x, y) => y[1] - x[1] || x[0] - y[0]);
            if (!major) continue;
            for (const key of piece) {
                cells.delete(key);
                out[major[0]]?.add(key);
                bandOf.set(key, major[0]);
            }
        }
    });
    return out;
}

/** Cells split into `bands` groups of about equal size by their height's rank, lowest first,
 * each edge moved to the biggest step in height near the even split. */
export function bandsByRank(tops: ReadonlyMap<number, number>, bands: number): Array<Set<number>> {
    const ranked = [...tops].sort((a, b) => a[1] - b[1]);
    const n = ranked.length;
    const edges: number[] = [];
    for (let b = 1; b < bands; b++) {
        const even = Math.floor((b * n) / bands);
        const lo = Math.max(1, even - Math.floor(n * BAND_SLACK));
        const hi = Math.min(n - 1, even + Math.floor(n * BAND_SLACK));
        let best = even;
        let step = -1;
        for (let k = lo; k <= hi; k++) {
            const gap = (ranked[k]?.[1] ?? 0) - (ranked[k - 1]?.[1] ?? 0);
            if (gap > step) [best, step] = [k, gap];
        }
        edges.push(Math.max(best, edges[edges.length - 1] ?? 0));
    }
    const out = Array.from({ length: bands }, () => new Set<number>());
    ranked.forEach(([key], k) => out[edges.filter(e => k >= e).length]?.add(key));
    return out;
}

/** How an act is framed, every floor of it alike. */
export interface ActFrame {
    readonly extent: Extent;
    readonly affine: Affine;
    /** the side of a grid cell, in world units */
    readonly cell: number;
}

/** The frame of an act's ground; undefined for no ground. */
export function frameOf(ground: readonly Triangle[]): ActFrame | undefined {
    const extent = extentOf(ground);
    if (!extent) return undefined;
    return {
        extent,
        affine: computeAffine(extent, MIN_SPAN),
        cell: gridSize(extent.xMax - extent.xMin, extent.zMax - extent.zMin, CELLS_ACROSS),
    };
}

/** The height half the cells stand below. */
export function medianHeight(heights: Iterable<number>): number | undefined {
    const sorted = [...heights].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
}

/** Water within an act's frame, those of its triangles that lie at or under a height. */
export function waterLayer(land: readonly LandPiece[], { extent, affine, cell }: ActFrame, upTo = Infinity): FloorplanLayer[] {
    const water = clipToExtent(waterOf(land), extent).filter(t => Math.min(t[0].y, t[1].y, t[2].y) <= upTo);
    return filledLayer(affine, cellLoops(trianglesToCells(water, cell), cell), WATER);
}

/** The ground's edges with no ground past them, at any height, but those over `hidden` ground. */
export const groundEdges = (ground: readonly Triangle[], cell: number, hidden: readonly Triangle[] = []): Segment[] =>
    outlineOf(ground, { step: cell, past: cell * PAST_EDGE_CELLS, hidden });

/** Edges as lines; nothing for no edges. */
export const edgeLines = (a: Affine, edges: readonly Segment[], stroke: string, strokeWidth: number): FloorplanLayer[] =>
    edges.length ? [{ stroke, strokeWidth, lineCap: 'round', paths: [linesPath(a, edges)] }] : [];

/** Layers an app that shades by height draws from the drawing's heights instead. */
export const asGround = (layers: readonly FloorplanLayer[]): FloorplanLayer[] => layers.map(l => ({ ...l, ground: true }));

/** Shapes filled, and edged in a thin line when given one; nothing for no shapes. */
export function filledLayer(a: Affine, loops: readonly Loop[], fill: string, stroke?: string): FloorplanLayer[] {
    if (!loops.length) return [];
    const paths = [loopsPath(a, loops)];
    return [{ fill, fillRule: 'evenodd', paths }, ...(stroke ? [{ stroke, strokeWidth: BAND_EDGE_WIDTH, paths }] : [])];
}

/** Shapes' outlines alone; nothing for no shapes. */
export const edge = (a: Affine, loops: readonly Loop[], stroke: string, strokeWidth: number): FloorplanLayer[] =>
    loops.length ? [{ stroke, strokeWidth, paths: [loopsPath(a, loops)] }] : [];

export interface ActMap {
    readonly affine: Affine;
    readonly drawing: FloorplanDrawingOutput;
    /** the median floor height, where the calibration pins stand */
    readonly refY: number;
}

/** An act's drawing, framed on its ground; undefined for an act with no ground (Sky Chase's,
 * whose land is the sky). */
export function actMap(land: readonly LandPiece[]): ActMap | undefined {
    const ground = groundOf(land);
    const frame = frameOf(ground);
    if (!frame) return undefined;
    const { affine, cell } = frame;
    const columns = cellColumns(ground, cell);
    const tops = fillPinholes(new Map([...columns].map(([key, ys]) => [key, ys[0] ?? 0])));
    const refY = medianHeight(tops.values());
    if (refY === undefined) return undefined;
    const layers: FloorplanLayer[] = [
        ...waterLayer(land, frame),
        ...edgeLines(affine, groundEdges(ground, cell), SHADED_EDGE, SHADED_EDGE_WIDTH),
        ...despeckle(bandsByRank(tops, GROUND_SHADES.length)).flatMap((cells, i) =>
            asGround(filledLayer(affine, cellLoops(cells, cell), GROUND_SHADES[i] ?? BAND_EDGE, BAND_EDGE)),
        ),
        /* the ground's outer edge, over everything */
        ...asGround(edge(affine, cellLoops(new Set(tops.keys()), cell), GROUND_EDGE, GROUND_EDGE_WIDTH)),
    ];
    /* a solid surface the game doesn't draw is a barrier round a stage in the open: as a line it
     * would read as a fence the player can't see */
    const walls = wallsOf(land.filter(p => p.flags & SA_SURFACE.drawn));
    const heights = heightsOf(affine, ground, wallParts(walls, columns, cell));
    return { affine, drawing: { ...drawing(layers), heights }, refY };
}

export interface ActLayerSpec {
    /** the layer's and its floorplan's id */
    readonly id: string;
    readonly name: string;
    /** the state's roomId for each stage and act this layer draws (stage × 8 + act) */
    readonly rooms: readonly number[];
    /** where one of an act's floors is, broadest first: the place, the act, the floor */
    readonly levels?: readonly string[];
    /** the heights the player is on this floor at, where the act has several */
    readonly yRange?: [number, number];
}

/** An act's layer: its drawing's frame, the player's heading as the game turns, and the core's
 * calibration pins. */
export function actLayer(spec: ActLayerSpec, map: Pick<ActMap, 'affine' | 'refY'>, priority: number, pins: readonly MapLandmark[] = []): MapLayer {
    return {
        id: spec.id,
        name: spec.name,
        priority,
        rooms: [...spec.rooms],
        ...(spec.levels ? { levels: [...spec.levels] } : {}),
        ...(spec.yRange ? { yRange: spec.yRange } : {}),
        svg: `maps/${spec.id}.svg`,
        affine: affineMatrix(map.affine),
        headingOffsetDeg: HEADING_OFFSET_DEG,
        headingSign: HEADING_SIGN,
        landmarks: [...calibration(map.affine, map.refY), ...pins],
    };
}

export const placeLocation = (name: string, layers: MapLayer[]): LocationMeta => ({
    name,
    map: { viewBox: [VIEW_W, VIEW_H], hysteresisMs: HYSTERESIS_MS, layers },
});
