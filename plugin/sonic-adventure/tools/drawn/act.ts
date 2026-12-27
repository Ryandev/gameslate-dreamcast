import type { Memory } from '../../../dreamcast/memory.js';
import type { Triangle } from '../../../dreamcast/ninja.js';
import { VIEW_H, VIEW_W, type Affine } from '../../../map/drawing.js';
import { floorCuts, hasFloors, HEADROOM } from '../floors.js';
import { cellColumns, stackedLevels } from '../../../map/raster.js';
import { landTableOf, readLand } from '../lands.js';
import { clipBelow, clipToExtent, frameOf, groundOf, waterOf } from '../maps.js';
import { actPins, type SetFiles } from '../pins.js';
import { placedGround } from '../placed.js';
import { drawnSurfaces, type Surface } from './faces.js';
import { actLight } from './light.js';
import { paintFloor, type Picture } from './painter.js';
import { roofsOf } from './roofs.js';
import type { TextureSource } from './textures.js';
import { usedSpots } from './used.js';

/** Pixels a drawing unit: an iPad's own, with the whole map across it. */
const SIZE = 2;

/** A map gets a picture when the game draws something on at least half its ground: under that it's bare colour, and its outline says more. */
export const worthDrawing = ({ stats }: Pick<Picture, 'stats'>): boolean => stats.painted >= stats.ground / 2;

/** All an act's pictures are made from: read once, painted a floor at a time. */
export interface Scene {
    /** what's walked on; its roofs (roofs.ts) are painted only where a floor has none */
    readonly ground: readonly Triangle[];
    readonly roofs: readonly Triangle[];
    readonly water: readonly Triangle[];
    readonly affine: Affine;
    /** the heights that part its floors, lowest first; none for an act of one map */
    readonly cuts: readonly number[];
    readonly surfaces: readonly Surface[];
    readonly textures: TextureSource;
}

/** An act with the ground, the water, the floors and the frame its outline has. */
export function sceneOf(mem: Memory, stage: number, act: number, files: SetFiles, textures: TextureSource): Scene {
    const table = landTableOf(mem, stage, act);
    if (table === undefined) throw new Error(`stage ${stage} act ${act} has no land`);
    const land = [...readLand(mem, table), ...placedGround(mem, stage, act, files)];
    const ground = groundOf(land);
    const frame = frameOf(ground);
    if (!frame) throw new Error(`stage ${stage} act ${act} has no ground`);
    const water = clipToExtent(waterOf(land), frame.extent);
    const surfaces = drawnSurfaces(mem, table, actLight(mem, files, stage, act));
    /* as the outline finds them, without drawing the outline again */
    const cuts = hasFloors(stage, act) ? floorCuts(stackedLevels(cellColumns(ground, frame.cell), HEADROOM)) : [];
    const roofs = roofsOf(ground, frame.cell, { pins: actPins(mem, stage, act, files).map(p => p.world), used: usedSpots(mem, stage, act, files) }, cuts);
    return { ground: ground.filter(t => !roofs.has(t)), roofs: [...roofs], water, affine: frame.affine, cuts, surfaces, textures };
}

/** One of an act's floors, the lowest 0; undefined past its last. */
export function paintScene({ ground, roofs, water, affine, cuts, surfaces, textures }: Scene, floor: number): Picture | undefined {
    if (floor > cuts.length) return undefined;
    const from = cuts[floor - 1] ?? -Infinity;
    const to = cuts[floor] ?? Infinity;
    const lying = water.filter(t => Math.min(t[0].y, t[1].y, t[2].y) <= to);
    const below = (tris: readonly Triangle[]) => (to === Infinity ? tris : clipBelow(tris, to));
    return paintFloor(affine, SIZE, VIEW_W * SIZE, VIEW_H * SIZE, { ground: below(ground), roofs: below(roofs), water: lying, from, whole: !cuts.length }, surfaces, textures);
}
