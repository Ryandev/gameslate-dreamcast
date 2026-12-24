import type { Memory } from '../../dreamcast/memory.js';
import { SA_STAGE_ACTS } from '../rooms.js';
import { SA_STAGE_COUNT } from './lands.js';

/*
 * What an act places: its set file, one per character (`SET0100S.BIN`: stage, act, the
 * character's letters), and the act's object list, whose kinds the entries name by number
 * (reshaped/sonic-adventure's src/object/placement.c and .h, src/system/loader.c; facts only).
 * An object kind is known by its step: the function its task runs, whose address is the US
 * build's (config/us/1st_read/symbols.txt).
 */

/** 1ST_READ.BIN's `object_lists[STAGE_COUNT][STAGE_ACTS]`. */
export const SA_OBJECT_LISTS = 0x8c1c143c;

/** The steps of the kinds the map pins. */
export const SA_STEPS = {
    emblem: 0x8c0a6b78 /* emblem_step: a field's emblem pickup */,
    itemBox: 0x8c05d10c /* item_box_step: O ITEMBOX */,
    itemBoxAir: 0x8c05d9f6 /* item_box_air_step: a floating box */,
    levelItem: 0x8c0698f6 /* level_item_step: O LevelItem, an upgrade or a lure */,
    savePoint: 0x8c064f40 /* savepoint_step: O Save Point, where a lost life starts again */,
    capsule: 0x8c062640 /* capsule_start: O RELEASE BOX, the animals' capsule that ends an act */,
    balloon: 0x8c059e20 /* balloon_step: O BALOON, Amy's goal */,
    frog: 0x8c0ed398 /* frog_step: S KAERU, Big's Froggy */,
    clearTrigger: 0x8c0a29a0 /* clear_trigger_step: O CLROBJ, a spot that ends the stage */,
    emeraldPiece: 0x8c05b6c0 /* piece_start: O EME P, where a Master Emerald piece can lie */,
} as const;

/** loader.c's `loader_suffixes`: each character's letters in a set file's name, by character
 * number. A character without a file for an act takes Sonic's. */
export const SA_SET_SUFFIXES = ['S', 'EG', 'M', 'K', 'TI', 'A', 'E', 'B'] as const;
const SONIC = 0;
/** loader.c's `loader_last_story_suffix`: while `last_story` is set, loader_read_set reads this
 * act's `…L.BIN` whatever the character, and Sonic's where it has none. */
export const SA_LAST_STORY_SUFFIX = 'L';

/* struct set_file: a count, then 28 bytes, then the entries; struct set_entry: id (Uint16:
 * the kind's number, and SET_PLAYER), ang (3 Sint16), pos and scl (NJS_POINT3) */
const HEADER_BYTES = 32;
const ENTRY_BYTES = 32;
const SET_KIND = 0x7fff;
/** placement.h's PLACEMENT_COUNT: no act places more. */
const MAX_ENTRIES = 1023;
/* struct object_list: count (Sint16), kinds; struct object_kind: create, level (Uint8),
 * attr (Sint16), range (Float), param, step, name: 20 bytes */
const KIND_BYTES = 20;
const KIND_STEP = 12;
/** More kinds than a list has: a pointer to something else. */
const MAX_KINDS = 1024;

export interface SetEntry {
    /** the kind's number in the act's object list */
    readonly kind: number;
    /** its turn about each axis, 0x10000 a turn */
    readonly ang: readonly [number, number, number];
    readonly pos: readonly [number, number, number];
    readonly scl: readonly [number, number, number];
}

/** loader.c's loader_read_set calls: the stem of each stage's set file names (an act's number
 * follows where a stage has several areas); a stage the table lacks has no set file. */
const NAMED_STEMS: ReadonlyMap<number, string> = new Map([
    [20, 'EGM1'],
    [21, 'EGM2'],
    [22, 'EGM3'],
    [23, 'ZERO'],
    [24, 'E101'],
    [25, 'E101R'],
    [36, 'SHT1'],
    [37, 'SHT2'],
]);
const AREA_STEMS: ReadonlyMap<number, string> = new Map([
    [26, 'SS0'],
    [27, 'SS0'],
    [28, 'SS0'],
    [29, 'EC0'],
    [32, 'EC3'],
    [33, 'MR0'],
    [34, 'PAST0'],
    [35, 'MCART0'],
    [38, 'SBOARD0'],
    [42, 'AL_RACE0'],
]);
/** the Chao gardens: one area each, numbered by garden */
const GARDENS: ReadonlyMap<number, string> = new Map([
    [39, 'GARDEN00'],
    [40, 'GARDEN01'],
    [41, 'GARDEN02'],
]);
/** the action stages (0 to 19) are named by stage and act, two digits each */
const LAST_NUMBERED_STAGE = 19;

/** A set file's name on the disc, for a stage's act and a character's letters, or undefined
 * where the stage loads none for that act. */
export function setFileName(stage: number, act: number, suffix: string): string | undefined {
    const two = (n: number) => String(n).padStart(2, '0');
    const stem =
        stage >= 0 && stage <= LAST_NUMBERED_STAGE
            ? `${two(stage)}${two(act)}`
            : AREA_STEMS.has(stage)
              ? `${AREA_STEMS.get(stage)}${act}`
              : act === 0
                ? (NAMED_STEMS.get(stage) ?? GARDENS.get(stage))
                : undefined;
    return stem === undefined ? undefined : `SONICADV/SET${stem}${suffix}.BIN`;
}

/** The set file each character plays an act with: its own, or Sonic's where it has none; none
 * where Sonic has none either. By character number. */
export function setFilesOf(stage: number, act: number, has: (path: string) => boolean): Array<string | undefined> {
    const sonic = setFileName(stage, act, SA_SET_SUFFIXES[SONIC]);
    return SA_SET_SUFFIXES.map(suffix => {
        const own = setFileName(stage, act, suffix);
        if (own !== undefined && has(own)) return own;
        return sonic !== undefined && has(sonic) ? sonic : undefined;
    });
}

/** The last story's own set file for an act (`SETSS00L.BIN`), or undefined where the act has
 * none and the last story plays it with Sonic's (loader_read_set's fallback). */
export function lastStoryFileOf(stage: number, act: number, has: (path: string) => boolean): string | undefined {
    const own = setFileName(stage, act, SA_LAST_STORY_SUFFIX);
    return own !== undefined && has(own) ? own : undefined;
}

/** A set file's entries. Throws on a file shorter than its count says, or a count no act has. */
export function readSet(data: Uint8Array): SetEntry[] {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (data.byteLength < HEADER_BYTES) throw new Error(`a set file of ${data.byteLength} bytes, shorter than its header`);
    const count = view.getUint32(0, true);
    if (count > MAX_ENTRIES) throw new Error(`a set file of ${count} entries`);
    if (HEADER_BYTES + count * ENTRY_BYTES > data.byteLength) throw new Error(`a set file of ${data.byteLength} bytes that says ${count} entries`);
    const out: SetEntry[] = [];
    for (let i = 0; i < count; i++) {
        const at = HEADER_BYTES + i * ENTRY_BYTES;
        const f = (k: number) => view.getFloat32(at + 8 + k * 4, true);
        const ang = (k: number) => view.getInt16(at + 2 + k * 2, true);
        out.push({ kind: view.getUint16(at, true) & SET_KIND, ang: [ang(0), ang(1), ang(2)], pos: [f(0), f(1), f(2)], scl: [f(3), f(4), f(5)] });
    }
    return out;
}

/** The step of each kind in the act's object list, by kind number. */
export function objectSteps(mem: Memory, stage: number, act: number): number[] {
    if (!Number.isInteger(stage) || stage < 0 || stage >= SA_STAGE_COUNT || !Number.isInteger(act) || act < 0 || act >= SA_STAGE_ACTS) {
        throw new Error(`no stage ${stage} act ${act} in object_lists`);
    }
    const list = mem.u32(SA_OBJECT_LISTS + (stage * SA_STAGE_ACTS + act) * 4);
    const count = mem.s16(list);
    if (count < 0 || count > MAX_KINDS) throw new Error(`an object list at 0x${list.toString(16)} with ${count} kinds`);
    const kinds = mem.u32(list + 4);
    return Array.from({ length: count }, (_, k) => mem.u32(kinds + k * KIND_BYTES + KIND_STEP));
}
