import { guard, type Condition, type MapLandmark } from '@mabelguide/sdk';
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
import { findEnemy } from '../enemies.js';
import { SA_CHARACTERS, type SaCharacter } from '../source.js';
import { exitOf } from './exits.js';
import { lastStoryFileOf, objectSteps, readSet, SA_STEPS, setFilesOf, type SetEntry } from './sets.js';

/*
 * An act's pins from what it places (tools/sets.ts): its field emblems, upgrades and lures, ways
 * out, goals, checkpoints, enemies, item boxes and the spots a Master Emerald shard can be. Each character plays an act with its own set file (or Sonic's), so a pin carries
 * the characters whose file places it, and hides while another is played. A spot placed in
 * several characters' files is one pin.
 */

type Placed = Omit<MapLandmark, 'id' | 'world' | 'hiddenWhen'> & {
    /** the characters it's there for, every one when absent (a level item: level_item.c shows it to
     * no other; a way out: exits.ts) */
    readonly shownTo?: readonly SaCharacter[];
    /** when it's there, for one that comes and goes with the story */
    readonly when?: Condition;
};

/* piece.c's PIECE_KIND: a place a piece can lie, not a mark for where Knuckles restarts */
const PIECE_KIND_MASK = 0xf;
const PIECE_PLACE = 0;

/** What a goal or a shard's spot says on its card. */
const CAPSULE: Placed = { label: 'Animal capsule', category: 'goals', context: 'Break it open to finish the act.' };
const BALLOON: Placed = { label: 'Balloon', category: 'goals', context: "Amy's goal: reach it to finish the stage." };
const FROGGY: Placed = { label: 'Froggy', category: 'goals', context: "Big's goal: catch him to finish the stage. He swims about from here." };
const EMERALD: Placed = { label: 'Chaos Emerald', category: 'goals', context: "Reach it to finish the stage. Once you've cleared the stage, an animal capsule stands here instead." };
const FINISH: Placed = { label: 'Goal', category: 'goals', context: 'Reach it to finish the stage.' };
const E102_FROGGY: Placed = { label: 'Froggy', category: 'goals', context: "E-102's goal: reach him to finish the stage." };
const SHARD: Placed = { label: 'Emerald shard spot', category: 'shards', context: 'A Master Emerald shard can be here. The stage has more spots than shards.' };

/** The goals only one stage's module has, by stage (emerald.c, final_clear_trigger_step's file and
 * stg01's frog.c). */
const STAGE_GOALS: ReadonlyMap<number, readonly [step: number, goal: Placed]> = new Map([
    [1, [0x0c90d200 /* beach_frog_step */, E102_FROGGY]],
    [2, [0x0c90c8c0 /* windy_emerald_step */, EMERALD]],
    [8, [0x0c90f1a0 /* icecap_emerald_step */, EMERALD]],
    [9, [0x0c923220 /* casino_emerald_step */, EMERALD]],
    [10, [0x0c912a00 /* final_clear_trigger_step */, FINISH]],
]);
/** Speed Highway's and Final Egg's first acts, which lead on to the next: each places a capsule away
 * from all its ground, that nobody reaches. */
const STRAY_CAPSULES: ReadonlySet<string> = new Set(['4-0', '10-0']);

/** What an entry is as a pin, by its kind's step, or undefined for a kind the map doesn't pin. */
function pinOf(step: number, e: SetEntry, stage: number, act: number): Placed | undefined {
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
        case SA_STEPS.savePoint:
            return { label: 'Checkpoint', category: 'checkpoints' };
        case SA_STEPS.capsule:
            return STRAY_CAPSULES.has(`${stage}-${act}`) ? undefined : CAPSULE;
        case SA_STEPS.clearTrigger:
            return FINISH;
        case SA_STEPS.balloon:
            return BALLOON;
        case SA_STEPS.frog:
            return FROGGY;
        case SA_STEPS.emeraldPiece:
            return (e.ang[0] & PIECE_KIND_MASK) === PIECE_PLACE ? SHARD : undefined;
        default:
            return stageGoal(stage, step) ?? enemyPin(stage, step) ?? exitPin(step, e, stage);
    }
}

function stageGoal(stage: number, step: number): Placed | undefined {
    const [goalStep, goal] = STAGE_GOALS.get(stage) ?? [];
    return goalStep === step ? goal : undefined;
}

/** An enemy, by the name its Ref entry and picture go by (enemies.ts). */
function enemyPin(stage: number, step: number): Placed | undefined {
    const enemy = findEnemy(stage, step);
    return enemy && { label: enemy.name, kind: 'enemy' };
}

/** A way out (exits.ts); every other kind (rings, springs, scenery) isn't pinned. */
function exitPin(step: number, e: SetEntry, stage: number): Placed | undefined {
    const exit = exitOf(stage, step, e);
    return exit && { ...exit, kind: 'exit' };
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
            shownTo: [placed.character],
        };
    }
    const flag = lureFlag(stage);
    /* a lure where level_item_set_flag sets no flag would stay after it's taken, like a
     * tracked one that isn't: no pin (the disc places none there) */
    if (flag === undefined) return undefined;
    /* level_item_places: every lure is Big's */
    return { label: 'Lure', category: 'upgrades', collectedBy: eventFlag(flag), context: "For Big's fishing rod.", shownTo: ['big'] };
}

/** Rounded to the tenth: the same spot in two characters' files is one pin. */
const spotKey = (p: Placed, pos: readonly number[]): string =>
    `${JSON.stringify([p.label, p.context, p.collectedBy, p.shownTo, p.when])}|${pos.map(v => v.toFixed(1)).join(',')}`;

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
            const placed = step === undefined ? undefined : pinOf(step, e, stage, act);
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
        const { shownTo } = spot.placed;
        if (shownTo === undefined) continue;
        for (const c of spot.characters) if (!shownTo.some(s => s === c)) spot.characters.delete(c);
        if (!shownTo.includes(LAST_STORY_CHARACTER)) spot.inLast = false;
    }
    /* an upgrade placed only in other characters' files: the game never shows it. The spots only
     * the last story shows come last, so the characters' pins keep the ids they had before it was
     * read */
    const kept = [...spots.values()].filter(s => s.characters.size > 0 || s.inLast);
    const ordered = [...kept.filter(s => s.characters.size > 0), ...kept.filter(s => s.characters.size === 0)];
    const counts = new Map<string, number>();
    return ordered.map(spot => {
        const { shownTo: _shownTo, when, ...placed } = spot.placed;
        const prefix = placed.category ?? placed.kind ?? 'pin';
        const n = counts.get(prefix) ?? 0;
        counts.set(prefix, n + 1);
        const byCharacter = hiddenFor(spot, playable, lastFile !== undefined);
        const hiddenWhen = when === undefined ? byCharacter : byCharacter === undefined ? { not: when } : { any: [{ not: when }, byCharacter] };
        return { id: `${prefix}_${stage}-${act}_${n}`, world: spot.world, ...placed, ...(hiddenWhen ? { hiddenWhen } : {}) };
    });
}
