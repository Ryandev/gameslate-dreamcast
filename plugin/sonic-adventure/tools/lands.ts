import type { Memory } from '../../dreamcast/memory.js';
import { collisionTriangles, type Triangle } from '../../dreamcast/ninja.js';
import { SA_STAGE_ACTS } from '../rooms.js';

/*
 * Sonic Adventure's lands: each act's level geometry, which the game both draws and collides
 * with (reshaped/sonic-adventure's src/collision/world.c and world.h, facts only). 1ST_READ.BIN's
 * `world_lands[STAGE_COUNT][STAGE_ACTS]` points at each act's land table, which lies in the
 * module (an overlay file, PRS-packed on the disc) the game loads for that stage. On the US disc
 * no land names a file of its own (LAND_FILE): every one is in its module.
 */

/** 1ST_READ.BIN's load address and `world_lands`, from config/us/1st_read/symbols.txt. */
export const SA_BOOT_ORIGIN = 0x8c010000;
export const SA_WORLD_LANDS = 0x8c19e9fc;
/** src/stage/stage.h: STAGE_COUNT. */
export const SA_STAGE_COUNT = 43;

/**
 * The module each stage's lands are in, and where the game loads it: the decomp's
 * config/us/<module>/splits.txt (its file, and its first section's start) and world.c's
 * includes (which module's land each row names). Station Square's three stage numbers share
 * ADV00's lands, and the Egg Carrier's outside (29) and inside (32) are two modules.
 */
export const SA_LAND_MODULES: ReadonlyMap<number, { file: string; origin: number }> = new Map(
    (
        [
            [0, 'STG00', 0x0c900000],
            [1, 'STG01', 0x0c900000],
            [2, 'STG02', 0x0c900000],
            [3, 'STG03', 0x0c900000],
            [4, 'STG04', 0x0c900000],
            [5, 'STG05', 0x0c900000],
            [6, 'STG06', 0x0c900000],
            [7, 'STG07', 0x0c900000],
            [8, 'STG08', 0x0c900000],
            [9, 'STG09', 0x0c900000],
            [10, 'STG10', 0x0c900000],
            [12, 'STG12', 0x0c900000],
            [15, 'B_CHAOS0', 0x0c900000],
            [16, 'B_CHAOS2', 0x0c900000],
            [17, 'B_CHAOS4', 0x0c900000],
            [18, 'B_CHAOS6', 0x0c900000],
            [19, 'B_CHAOS7', 0x0c900000],
            [20, 'B_EGM1', 0x0c900000],
            [21, 'B_EGM2', 0x0c900000],
            [22, 'B_EGM3', 0x0c900000],
            [23, 'B_ROBO', 0x0c900000],
            [24, 'B_E101', 0x0c900000],
            [25, 'B_E101_R', 0x0c900000],
            [26, 'ADV00', 0x0c900000],
            [27, 'ADV00', 0x0c900000],
            [28, 'ADV00', 0x0c900000],
            [29, 'ADV0100', 0x0c920000],
            [32, 'ADV0130', 0x0c920000],
            [33, 'ADV02', 0x0c900000],
            [34, 'ADV03', 0x0c900000],
            [35, 'MINICART', 0x0c900000],
            [38, 'SBOARD', 0x0c900000],
            [39, 'AL_GARDEN00', 0x0cb80000],
            [40, 'AL_GARDEN01', 0x0cb80000],
            [41, 'AL_GARDEN02', 0x0cb80000],
            [42, 'AL_RACE', 0x0cb80000],
        ] as const
    ).map(([stage, file, origin]) => [stage, { file: `SONICADV/${file}.PRS`, origin }]),
);

/* struct land_table: count, motion_count, flags, users (Sint16 each), clip, entries, motions,
 * pvm, texlist, file, data */
const TABLE = { count: 0, flags: 4, entries: 12 } as const;
/* struct land_entry: center, radius, size_y, size_z, object, blocks, flags: 36 bytes */
const ENTRY = { center: 0, object: 24, flags: 32, bytes: 36 } as const;
const LAND_FILE = 0x10;
/** world.c's LAND_NO_MODEL: a number some US land tables hold in a model's place, drawn as
 * nothing (world_land_draw_visible skips it). */
const LAND_NO_MODEL = 405;
/** More entries than any act has: a pointer to something else. */
const MAX_ENTRIES = 4096;

/** world.h's world flags, as a land entry carries them beside LAND_DRAWN. */
export const SA_SURFACE = {
    solid: 0x1,
    water: 0x2,
    hurts: 0x10000,
    drawn: 0x80000000,
} as const;

export interface LandPiece {
    /** the entry's world and land flags (SA_SURFACE) */
    readonly flags: number;
    readonly triangles: readonly Triangle[];
}

/** The land table `world_lands` names for an act, or undefined for an act with none. */
export function landTableOf(mem: Memory, stage: number, act: number): number | undefined {
    if (!Number.isInteger(stage) || stage < 0 || stage >= SA_STAGE_COUNT || !Number.isInteger(act) || act < 0 || act >= SA_STAGE_ACTS) {
        throw new Error(`no stage ${stage} act ${act} in world_lands`);
    }
    const table = mem.u32(SA_WORLD_LANDS + (stage * SA_STAGE_ACTS + act) * 4);
    return table === 0 ? undefined : table;
}

/** Each entry of a land table, its flags and its model's triangles in the world. */
export function readLand(mem: Memory, table: number): LandPiece[] {
    const count = mem.s16(table + TABLE.count);
    const flags = mem.s16(table + TABLE.flags);
    if (count < 0 || count > MAX_ENTRIES) throw new Error(`a land table at 0x${table.toString(16)} with ${count} entries`);
    if (flags & LAND_FILE) throw new Error(`the land table at 0x${table.toString(16)} names a file (LAND_FILE), which no US land does`);
    const entries = mem.u32(table + TABLE.entries);
    const placeholders = new Set([LAND_NO_MODEL]);
    const pieces: LandPiece[] = [];
    for (let i = 0; i < count; i++) {
        const entry = entries + i * ENTRY.bytes;
        const object = mem.u32(entry + ENTRY.object);
        pieces.push({
            flags: mem.u32(entry + ENTRY.flags),
            triangles: object === 0 ? [] : collisionTriangles(mem, object, placeholders),
        });
    }
    return pieces;
}
