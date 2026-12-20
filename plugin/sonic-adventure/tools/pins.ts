import type { Condition, MapLandmark } from '@gameslate/sdk';
import type { Memory } from '../../dreamcast/memory.js';
import {
    emblemBit,
    eventFlag,
    fieldEmblemNumber,
    itemBoxKind,
    kindOf,
    areaOf,
    LEVEL_ITEM_COUNT,
    lureFlag,
    SA_UPGRADES,
    type SaUpgrade,
} from '../pins.js';
import { SA_CHARACTERS } from '../source.js';
import { objectSteps, readSet, SA_STEPS, setFilesOf, type SetEntry } from './sets.js';

/*
 * An act's pins from what it places (tools/sets.ts): its field emblems, upgrades and lures, and
 * item boxes. Each character plays an act with its own set file (or Sonic's), so a pin carries
 * the characters whose file places it, and hides while another is played. A spot placed in
 * several characters' files is one pin.
 */

type Placed = Omit<MapLandmark, 'id' | 'world' | 'hiddenWhen'> & {
    /** the one character it's there for (a level item: level_item.c shows it to no other) */
    readonly only?: string;
};

/** What an entry is as a pin, by its kind's step, or undefined for a kind the map doesn't pin. */
function pinOf(step: number, e: SetEntry, stage: number): Placed | undefined {
    switch (step) {
        case SA_STEPS.emblem: {
            const n = fieldEmblemNumber(stage, e.scl[0]);
            return { label: 'Emblem', category: 'emblems', collectedBy: emblemBit(n) };
        }
        case SA_STEPS.levelItem:
            return levelItemPin(kindOf(e.scl[0], LEVEL_ITEM_COUNT), stage);
        case SA_STEPS.itemBox:
            return { label: itemBoxKind(e.scl[0]), category: 'item-boxes', context: 'In an item box.' };
        case SA_STEPS.itemBoxAir:
            return { label: itemBoxKind(e.scl[0]), category: 'item-boxes', context: 'In a floating item box.' };
        default:
            /* every other kind (rings, springs, enemies) isn't pinned */
            return undefined;
    }
}

/** The upgrade a stand shows its character (level_item_pick): the placed one where it's found in
 * this kind of field, else the character's first that is; none when the character has none
 * here. */
function shownUpgrade(placed: SaUpgrade, stage: number): SaUpgrade | undefined {
    const area = areaOf(stage);
    if (placed.area === area) return placed;
    return SA_UPGRADES.find(u => u.character === placed.character && u.area === area);
}

function levelItemPin(kind: number, stage: number): Placed | undefined {
    const placed = SA_UPGRADES[kind];
    if (placed) {
        /* the stand ends on the placed upgrade's flag, whichever it shows (level_item_pick) */
        const upgrade = shownUpgrade(placed, stage);
        if (!upgrade) return undefined;
        return {
            label: upgrade.name,
            category: 'upgrades',
            collectedBy: eventFlag(placed.flag),
            only: placed.character,
        };
    }
    const flag = lureFlag(stage);
    /* a lure where level_item_set_flag sets no flag would stay after it's taken, like a
     * tracked one that isn't: no pin (the disc places none there) */
    if (flag === undefined) return undefined;
    /* level_item_places: every lure is Big's */
    return { label: 'Lure', category: 'upgrades', collectedBy: eventFlag(flag), context: "For Big's fishing rod.", only: 'big' };
}

/** Rounded to the tenth: the same spot in two characters' files is one pin. */
const spotKey = (p: Placed, pos: readonly number[]): string =>
    `${p.label}|${p.context ?? ''}|${JSON.stringify(p.collectedBy ?? null)}|${pos.map(v => v.toFixed(1)).join(',')}`;

/** Shown only while one of these characters is played: none when every character with a file
 * for the act places it. */
function hiddenFor(characters: ReadonlySet<string>, playable: ReadonlySet<string>): Condition | undefined {
    if ([...playable].every(c => characters.has(c))) return undefined;
    const variants: Condition[] = [...characters].map(c => ({ variant: c }));
    return { not: variants.length === 1 && variants[0] ? variants[0] : { any: variants } };
}

/** The disc's files, as the pins read them. */
export interface SetFiles {
    has(path: string): boolean;
    read(path: string): Uint8Array;
}

/** An act's pins, ids `<category>_<stage>-<act>_<n>` in the order the files place them. */
export function actPins(mem: Memory, stage: number, act: number, files: SetFiles): MapLandmark[] {
    const byCharacter = setFilesOf(stage, act, p => files.has(p));
    const steps = byCharacter.some(f => f !== undefined) ? objectSteps(mem, stage, act) : [];
    const spots = new Map<string, { placed: Placed; world: [number, number, number]; characters: Set<string> }>();
    const playable = new Set<string>();
    const readOnce = new Map<string, SetEntry[]>();
    byCharacter.forEach((file, c) => {
        const character = SA_CHARACTERS[c];
        if (file === undefined || character === undefined) return;
        playable.add(character);
        const entries = readOnce.get(file) ?? readSet(files.read(file));
        readOnce.set(file, entries);
        for (const e of entries) {
            const step = steps[e.kind];
            /* the practice stage's file places kinds past its three-kind list, which placement.c
             * reads unchecked: no kind the map knows, so no pin */
            const placed = step === undefined ? undefined : pinOf(step, e, stage);
            if (!placed) continue;
            const key = spotKey(placed, e.pos);
            const known = spots.get(key);
            if (known) known.characters.add(character);
            else spots.set(key, { placed, world: [e.pos[0], e.pos[1], e.pos[2]], characters: new Set([character]) });
        }
    });
    const counts = new Map<string, number>();
    return [...spots.values()].flatMap(({ placed: { only, ...placed }, world, characters }) => {
        if (only !== undefined) for (const c of characters) if (c !== only) characters.delete(c);
        /* an upgrade placed only in other characters' files: the game never shows it */
        if (characters.size === 0) return [];
        const category = placed.category ?? 'pin';
        const n = counts.get(category) ?? 0;
        counts.set(category, n + 1);
        const hiddenWhen = hiddenFor(characters, playable);
        return [{ id: `${category}_${stage}-${act}_${n}`, world, ...placed, ...(hiddenWhen ? { hiddenWhen } : {}) }];
    });
}
