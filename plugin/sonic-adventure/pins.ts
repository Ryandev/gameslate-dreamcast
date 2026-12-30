import type { Condition } from '@mabelguide/sdk';
import type { SaCharacter } from './source.js';

/*
 * What the map's pins name and how the state says they're taken, from reshaped/sonic-adventure
 * (facts only): src/progress/emblem.c (a field's emblems and their save bits),
 * src/object/level_item.c and .h (the upgrades, the character each is for and the event flag it
 * sets), src/object/item_box.h (what a box holds). The positions come from the player's disc at
 * build time (tools/pins.ts); nothing here is the game's data beyond ids and names.
 */

/** The state's flag sets: the save's emblem bits (17 bytes, emblem n is bit n % 8 of byte
 * n / 8), and event_flags (a byte a flag, 0 or 1). */
export const EMBLEM_SET = 'emblems';
export const EVENT_SET = 'events';
/** The state's flag, true while the last story plays (`last_story`): the map's pins in an act
 * with the last story's own set file follow it (tools/pins.ts). */
export const SA_LAST_STORY_FLAG = 'last-story';

/** The pins' categories, as the pack lists them. */
export const SA_PIN_CATEGORIES = [
    { id: 'emblems', label: 'Field emblems', shownByDefault: true, icon: 'bonus' },
    { id: 'upgrades', label: 'Upgrades', shownByDefault: true, icon: 'powerup' },
    { id: 'goals', label: 'Goals', shownByDefault: true, icon: 'start' },
    { id: 'checkpoints', label: 'Checkpoints', shownByDefault: true, icon: 'switch' },
    /* dense, or most of an act's puzzle: off until the player asks */
    { id: 'item-boxes', label: 'Item boxes', shownByDefault: false, icon: 'item' },
    { id: 'shards', label: 'Emerald shard spots', shownByDefault: false, icon: 'secret' },
] as const;

/** emblem.c's emblem_step: the first of each field's four pickups' emblem numbers, by the stage
 * the pickup is placed in (a field's later stage numbers take its first's; the Past takes Mystic
 * Ruins'). The Egg Carrier's inside (32) isn't among its cases, so takes the default. */
/** emblem.c's default: any other stage takes Station Square's. */
const DEFAULT_FIELD_EMBLEM = 118;
const FIELD_EMBLEMS: ReadonlyMap<number, number> = new Map([
    [26, DEFAULT_FIELD_EMBLEM],
    [27, DEFAULT_FIELD_EMBLEM],
    [28, DEFAULT_FIELD_EMBLEM],
    [29, 122],
    [30, 122],
    [31, 122],
    [33, 126],
    [34, 126],
]);
export const FIELD_EMBLEM_PICKUPS = 4;
/** Each field's first emblem number, for the Emblems checklist: Station Square, the Egg Carrier,
 * Mystic Ruins. */
export const FIELD_FIRST_EMBLEMS = { stationSquare: DEFAULT_FIELD_EMBLEM, eggCarrier: 122, mysticRuins: 126 } as const;

export const emblemBit = (n: number): Condition => ({ bit: { set: EMBLEM_SET, index: n >> 3, mask: 1 << (n & 7) } });
/** event_flag_check's test: the flag's byte isn't 0. */
export const eventFlag = (flag: number): Condition => ({ not: { byte: { set: EVENT_SET, index: flag, eq: 0 } } });

/** A field emblem pickup's emblem number: its field's first, plus the whole part of its scl.x
 * (0 to 3, as emblem_step reads it). */
export function fieldEmblemNumber(stage: number, sclX: number): number {
    const pick = sclX >= 3 ? 3 : sclX >= 2 ? 2 : sclX >= 1 ? 1 : 0;
    return (FIELD_EMBLEMS.get(stage) ?? DEFAULT_FIELD_EMBLEM) + Math.min(pick, FIELD_EMBLEM_PICKUPS - 1);
}

/** An upgrade: its name, the character it's for (a variant id) and the event flag its taking
 * sets (level_item.c's level_item_flags and level_item_places, by level_item_kind). */
export interface SaUpgrade {
    readonly name: string;
    readonly character: SaCharacter;
    readonly flag: number;
    /** the kind of field it's found in (level_item_places) */
    readonly area: SaArea;
    /** where it's won instead, for one no field holds (mole.c's mole_end gives Amy both of hers) */
    readonly won?: string;
}

/** level_item.c's areas: the kinds of field an upgrade is found in. */
export type SaArea = 'station-square' | 'egg-carrier' | 'mystic-ruins' | 'other';

/** level_item_pick's area for a stage: Station Square's three numbers, the Egg Carrier's four
 * (inside too), Mystic Ruins and the Past; any other stage is "other". */
export function areaOf(stage: number): SaArea {
    if (stage >= 26 && stage <= 28) return 'station-square';
    if (stage >= 29 && stage <= 32) return 'egg-carrier';
    if (stage === 33 || stage === 34) return 'mystic-ruins';
    return 'other';
}

const HEDGEHOG_HAMMER = 'won at Hedgehog Hammer on the Egg Carrier';

export const SA_UPGRADES: readonly SaUpgrade[] = [
    { name: 'Crystal Ring', character: 'sonic', flag: 142, area: 'station-square' },
    { name: 'Light Speed Shoes', character: 'sonic', flag: 141, area: 'station-square' },
    { name: 'Ancient Light', character: 'sonic', flag: 159, area: 'mystic-ruins' },
    { name: 'Jet Anklet', character: 'tails', flag: 205, area: 'station-square' },
    { name: 'Rhythm Badge', character: 'tails', flag: 219, area: 'mystic-ruins' },
    { name: 'Fighting Gloves', character: 'knuckles', flag: 282, area: 'mystic-ruins' },
    { name: 'Shovel Claw', character: 'knuckles', flag: 281, area: 'mystic-ruins' },
    { name: 'Long Hammer', character: 'amy', flag: 350, area: 'egg-carrier', won: HEDGEHOG_HAMMER },
    { name: 'Warrior Feather', character: 'amy', flag: 338, area: 'mystic-ruins', won: HEDGEHOG_HAMMER },
    { name: 'Laser Blaster', character: 'e-102', flag: 394, area: 'egg-carrier' },
    { name: 'Jet Booster', character: 'e-102', flag: 393, area: 'egg-carrier' },
    { name: 'Power Rod', character: 'big', flag: 465, area: 'mystic-ruins' },
    { name: 'Life Belt', character: 'big', flag: 464, area: 'mystic-ruins' },
];

/** level_item.c's level_item_set_flag: a lure sets the flag of the field it's taken in, by
 * stage; elsewhere none. */
const LURE_FLAGS: ReadonlyMap<number, number> = new Map([
    [32, 478],
    [8, 479],
    [26, 480],
    [27, 480],
    [28, 480],
    [33, 481],
]);
export const lureFlag = (stage: number): number | undefined => LURE_FLAGS.get(stage);

/** item_box.h's enum item_kind: what a box holds, by its scl.x. */
export const SA_ITEM_BOX_KINDS = [
    'Speed up',
    'Invincibility',
    '5 rings',
    '10 rings',
    'Random rings',
    'Shield',
    'Extra life',
    'Bomb',
    'Magnetic shield',
] as const;

/** A kind number from scl.x as item_box_step and level_item_step take it: truncated, below 0
 * the last kind, past the end the first. */
export function kindOf(sclX: number, count: number): number {
    const k = Math.trunc(sclX);
    if (k < 0) return count - 1;
    return k >= count ? 0 : k;
}

/** What a box holds, by its scl.x. */
export const itemBoxKind = (sclX: number): string =>
    SA_ITEM_BOX_KINDS[kindOf(sclX, SA_ITEM_BOX_KINDS.length)] ?? SA_ITEM_BOX_KINDS[0];

/** level_item.h's LEVEL_ITEM_COUNT: the upgrades, then five lures. */
export const LEVEL_ITEM_COUNT = SA_UPGRADES.length + 5;
