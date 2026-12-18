/*
 * Where the player is, as a registry location: one per stage id the decomp's src/stage/stage.h
 * names (STAGE_BEACH = 1 is Emerald Coast), named as the game's own title cards and menus name
 * them, and `menus` for everything that isn't a stage. Station Square's and the Egg Carrier's
 * extra numbers are the same places. plugin/registry/games/sonic-adventure/manifest.json lists
 * the same ids and names (places.test.ts).
 */

export interface SaPlace {
    readonly id: string;
    readonly name: string;
}

export const SA_MENUS: SaPlace = { id: 'menus', name: 'Menus' };

export const placeId = (name: string): string =>
    name
        .toLowerCase()
        .replace(/'/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

/* stage id → name; 11, 13 and 14 are no stage */
const STAGE_NAMES: ReadonlyArray<readonly [number, string]> = [
    [0, 'Hedgehog Hammer'],
    [1, 'Emerald Coast'],
    [2, 'Windy Valley'],
    [3, 'Twinkle Park'],
    [4, 'Speed Highway'],
    [5, 'Red Mountain'],
    [6, 'Sky Deck'],
    [7, 'Lost World'],
    [8, 'Ice Cap'],
    [9, 'Casinopolis'],
    [10, 'Final Egg'],
    [12, 'Hot Shelter'],
    [15, 'Chaos 0'],
    [16, 'Chaos 2'],
    [17, 'Chaos 4'],
    [18, 'Chaos 6'],
    [19, 'Perfect Chaos'],
    [20, 'Egg Hornet'],
    [21, 'Egg Walker'],
    [22, 'Egg Viper'],
    [23, 'ZERO'],
    [24, 'E-101 Beta'],
    [25, 'E-101R'],
    [26, 'Station Square'],
    [27, 'Station Square'],
    [28, 'Station Square'],
    [29, 'Egg Carrier'],
    [30, 'Egg Carrier'],
    [31, 'Egg Carrier'],
    [32, 'Egg Carrier'],
    [33, 'Mystic Ruins'],
    [34, 'The Past'],
    [35, 'Twinkle Circuit'],
    [36, 'Sky Chase Act 1'],
    [37, 'Sky Chase Act 2'],
    [38, 'Sand Hill'],
    [39, 'Station Square Chao Garden'],
    [40, 'Egg Carrier Chao Garden'],
    [41, 'Mystic Ruins Chao Garden'],
    [42, 'Chao Race'],
];

export const SA_STAGES: ReadonlyMap<number, SaPlace> = new Map(
    STAGE_NAMES.map(([stage, name]) => [stage, { id: placeId(name), name }]),
);

/** Every place a state can name, by id. */
export const SA_PLACES: ReadonlyMap<string, SaPlace> = new Map(
    [SA_MENUS, ...SA_STAGES.values()].map(p => [p.id, p]),
);

/* A stage number with no place (a hacked game's, past the game's table) is shown as its number,
 * and the rest of the state kept: the index exception of the fail-loud rule's "The game's own
 * value" (decided 2026-12-17). */
const RAW_STAGE_ID = /^stage-(-?\d+)$/;

/** The location id a stage number is: its place's, or `stage-<n>` for a number with no place. */
export function stagePlaceId(stage: number): string {
    return SA_STAGES.get(stage)?.id ?? `stage-${stage}`;
}

/** Whether a location id is a stage number's with no place (`stage-<n>`), not a place's. */
export function isRawStageId(id: string): boolean {
    return RAW_STAGE_ID.test(id);
}

/** The name a location id reads as: its place's, `stage <n>` for a stage number with no place;
 * throws on any other id (the source makes no other). */
export function getPlaceName(id: string): string {
    const place = SA_PLACES.get(id);
    if (place) return place.name;
    const raw = RAW_STAGE_ID.exec(id);
    if (!raw) throw new Error(`sonic-adventure: no place ${id}`);
    return `stage ${raw[1]}`;
}
