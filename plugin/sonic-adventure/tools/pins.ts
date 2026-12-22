import { guard, type Condition, type MapLandmark } from '@gameslate/sdk';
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
    SA_LAST_STORY_FLAG,
    SA_UPGRADES,
    type SaUpgrade,
} from '../pins.js';
import { SA_CHARACTERS } from '../source.js';
import { lastStoryFileOf, objectSteps, readSet, SA_STEPS, setFilesOf, type SetEntry } from './sets.js';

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

/** The state's flag while the last story plays (source.ts reads `last_story`). */
const LAST_STORY: Condition = { flag: SA_LAST_STORY_FLAG };
/** story_characters[STORY_LAST] (modules/advertise/trial.c): the last story plays as Sonic, so
 * its file's upgrades are shown to him alone (level_item_pick reads get_character). */
const LAST_STORY_CHARACTER = 'sonic';

/** Which characters a spot is shown to: every one with a file for the act, none, or those the
 * condition names. */
function characterShown(characters: ReadonlySet<string>, playable: ReadonlySet<string>): 'all' | 'none' | Condition {
    const variants: Condition[] = [...characters].map(c => ({ variant: c }));
    if (variants.length === 0) return 'none';
    if ([...playable].every(c => characters.has(c))) return 'all';
    return variants.length === 1 && variants[0] ? variants[0] : { any: variants };
}

/** When a spot is hidden. With no last story file of its own the act plays as Sonic's in the
 * last story, Sonic being who it plays as, so the characters alone decide. With one, the last
 * story shows that file's spots and no other's. */
function hiddenFor(spot: Pick<Spot, 'characters' | 'inLast'>, playable: ReadonlySet<string>, lastFile: boolean): Condition | undefined {
    const shown = characterShown(spot.characters, playable);
    if (!spot.inLast) {
        guard(shown !== 'none', 'sonic-adventure: a pin no set file places');
        const byCharacter = shown === 'all' ? undefined : { not: shown };
        if (!lastFile) return byCharacter;
        return byCharacter === undefined ? LAST_STORY : { any: [LAST_STORY, byCharacter] };
    }
    if (shown === 'all') return undefined;
    return { not: shown === 'none' ? LAST_STORY : { any: [LAST_STORY, shown] } };
}

/** The disc's files, as the pins read them. */
export interface SetFiles {
    has(path: string): boolean;
    read(path: string): Uint8Array;
}

interface Spot {
    placed: Placed;
    world: [number, number, number];
    characters: Set<string>;
    /** placed by the last story's own file */
    inLast: boolean;
}

/** An act's pins, ids `<category>_<stage>-<act>_<n>` in the order the files place them (the
 * characters' files, then the last story's). */
export function actPins(mem: Memory, stage: number, act: number, files: SetFiles): MapLandmark[] {
    const has = (p: string) => files.has(p);
    const byCharacter = setFilesOf(stage, act, has);
    const lastFile = lastStoryFileOf(stage, act, has);
    const steps = byCharacter.some(f => f !== undefined) || lastFile !== undefined ? objectSteps(mem, stage, act) : [];
    const spots = new Map<string, Spot>();
    const playable = new Set<string>();
    const readOnce = new Map<string, SetEntry[]>();
    const place = (file: string, mark: (spot: Spot) => void) => {
        const entries = readOnce.get(file) ?? readSet(files.read(file));
        readOnce.set(file, entries);
        for (const e of entries) {
            const step = steps[e.kind];
            /* the practice stage's file places kinds past its three-kind list, which placement.c
             * reads unchecked: no kind the map knows, so no pin */
            const placed = step === undefined ? undefined : pinOf(step, e, stage);
            if (!placed) continue;
            const key = spotKey(placed, e.pos);
            const spot = spots.get(key) ?? { placed, world: [e.pos[0], e.pos[1], e.pos[2]], characters: new Set<string>(), inLast: false };
            spots.set(key, spot);
            mark(spot);
        }
    };
    byCharacter.forEach((file, c) => {
        const character = SA_CHARACTERS[c];
        if (file === undefined || character === undefined) return;
        playable.add(character);
        place(file, spot => spot.characters.add(character));
    });
    if (lastFile !== undefined) place(lastFile, spot => (spot.inLast = true));
    for (const spot of spots.values()) {
        const only = spot.placed.only;
        if (only === undefined) continue;
        for (const c of spot.characters) if (c !== only) spot.characters.delete(c);
        if (only !== LAST_STORY_CHARACTER) spot.inLast = false;
    }
    /* an upgrade placed only in other characters' files: the game never shows it. The spots only
     * the last story shows come last, so the characters' pins keep the ids they had before it was
     * read */
    const kept = [...spots.values()].filter(s => s.characters.size > 0 || s.inLast);
    const ordered = [...kept.filter(s => s.characters.size > 0), ...kept.filter(s => s.characters.size === 0)];
    const counts = new Map<string, number>();
    return ordered.map(spot => {
        const { only: _only, ...placed } = spot.placed;
        const category = placed.category ?? 'pin';
        const n = counts.get(category) ?? 0;
        counts.set(category, n + 1);
        const hiddenWhen = hiddenFor(spot, playable, lastFile !== undefined);
        return { id: `${category}_${stage}-${act}_${n}`, world: spot.world, ...placed, ...(hiddenWhen ? { hiddenWhen } : {}) };
    });
}
