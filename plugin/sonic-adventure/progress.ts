import { guard, guardNotNull } from '@mabelguide/sdk';
import { SA_UPGRADES } from './pins.js';
import type { SaCharacter } from './source.js';

/*
 * What the save says of a player's progress, from reshaped/sonic-adventure (facts only):
 * src/progress/emblem.c (each emblem's number: the action stages' missions, the mini-games', the
 * Chao Race's, the stories'), src/progress/progress.h (the event flags: who is playable, whose
 * story has ended, which of a story's stages it has cleared), src/hud/hud.c's
 * mission_check_action and src/player/race.c (what each grade asks: Tails races a faster rival
 * for A), modules/al_race (the race's emblems) and modules/summary/staff_roll.c (a story's
 * emblem as its credits end).
 */

/** The six characters with a story, in the game's order (progress.h's PLAYABLE and CLEAR flags,
 * staff_roll.c's story order but Big before E-102 there, which the emblems don't follow). */
export const SA_STORY_CHARACTERS = ['sonic', 'tails', 'knuckles', 'amy', 'e-102', 'big'] as const satisfies readonly SaCharacter[];
export type SaStoryCharacter = (typeof SA_STORY_CHARACTERS)[number];

/** progress.h: FLAG_PLAYABLE_SONIC (65) to FLAG_PLAYABLE_BIG (70), FLAG_CLEAR_SONIC (72) to
 * FLAG_CLEAR_BIG (77), in SA_STORY_CHARACTERS' order. */
const FLAG_PLAYABLE_FIRST = 65;
const FLAG_CLEAR_FIRST = 72;
export const playableFlag = (c: SaStoryCharacter): number => FLAG_PLAYABLE_FIRST + SA_STORY_CHARACTERS.indexOf(c);
export const storyClearFlag = (c: SaStoryCharacter): number => FLAG_CLEAR_FIRST + SA_STORY_CHARACTERS.indexOf(c);
/** FLAG_ALL_CLEAR: each of the six stories has ended; FLAG_CLEAR_LAST: the last story has. */
export const FLAG_ALL_CLEAR = 71;
export const FLAG_CLEAR_LAST = 78;

/** progress.h's FLAG_<character>_CLEAR_<stage>: the stages each story records cleared, by stage
 * number (stage.h's STAGE_ ids), in flag order. */
export const SA_STORY_CLEARS: Readonly<Record<SaStoryCharacter, ReadonlyArray<readonly [number, number]>>> = {
    sonic: [
        [1, 166],
        [2, 167],
        [9, 168],
        [3, 169],
        [4, 170],
        [5, 171],
        [8, 172],
        [6, 173],
        [7, 174],
        [10, 175],
        [15, 176],
        [17, 177],
        [18, 178],
        [20, 179],
        [22, 180],
        [36, 181],
        [37, 182],
    ],
    tails: [
        [2, 225],
        [9, 226],
        [4, 227],
        [8, 228],
        [6, 229],
        [38, 230],
        [17, 231],
        [21, 232],
        [20, 233],
        [36, 234],
        [37, 235],
        [1, 236],
        [5, 237],
    ],
    knuckles: [
        [9, 287],
        [4, 288],
        [5, 289],
        [7, 290],
        [16, 291],
        [18, 292],
        [17, 293],
        [6, 294],
    ],
    amy: [
        [3, 342],
        [12, 343],
        [10, 344],
        [23, 345],
    ],
    'e-102': [
        [1, 411],
        [2, 412],
        [5, 413],
        [12, 414],
        [10, 415],
        [24, 416],
        [25, 417],
    ],
    big: [
        [1, 469],
        [12, 470],
        [3, 471],
        [8, 472],
        [18, 473],
    ],
};

/** The save's mission grades: A is the hardest. */
export const SA_GRADES = ['A', 'B', 'C'] as const;
export type SaGrade = (typeof SA_GRADES)[number];
/** A grade's emblem lies this far past A's: B one block of 32 on, C two. */
const GRADE_BLOCK = 32;

/** Each story character's action stages with emblems, in the order the game's Emblem Results
 * page lists them (its story's order: advertise's emblem pages, row by row, checked against the
 * disc by tools/disc.test.ts), and the stage's A emblem (B and C a block on each): the save's
 * emblem numbers, as the decomp lays them out. */
const STAGE_EMBLEMS: Readonly<Record<SaStoryCharacter, ReadonlyArray<readonly [number, number]>>> = {
    sonic: [
        [1, 0],
        [2, 1],
        [9, 8],
        [8, 7],
        [3, 2],
        [4, 3],
        [5, 4],
        [6, 5],
        [7, 6],
        [10, 9],
    ],
    tails: [
        [2, 10],
        [9, 14],
        [8, 13],
        [6, 12],
        [4, 11],
    ],
    knuckles: [
        [4, 15],
        [9, 19],
        [5, 16],
        [7, 18],
        [6, 17],
    ],
    amy: [
        [3, 20],
        [12, 22],
        [10, 21],
    ],
    'e-102': [
        [10, 26],
        [1, 23],
        [2, 24],
        [5, 25],
        [12, 27],
    ],
    big: [
        [3, 29],
        [8, 30],
        [1, 28],
        [12, 31],
    ],
};

/** A character's action stages with emblems, in the Emblem Results page's order. */
export const emblemStages = (c: SaStoryCharacter): number[] => STAGE_EMBLEMS[c].map(([stage]) => stage);

/** The stages a story plays that have no emblems of its character's, each with the stage its
 * story plays just before: the decomp's story tables (progress/story.c), whose sections run in
 * the story's order. Sonic's section after Ice Cap's goes on to Sky Chase Act 1, and the one after
 * Red Mountain's to Act 2; Tails' after Ice Cap's to Sky Chase Act 1, the next to Sand Hill, and a
 * later one, before Sky Deck's, to Act 2. No boss is listed: a story's steps leave the bosses out,
 * as their names would tell what's ahead (design rule 11), and a step can't be held back on its own. */
const STORY_ONLY_STAGES: Readonly<Record<SaStoryCharacter, ReadonlyArray<readonly [after: number, stage: number]>>> = {
    sonic: [
        [8, 36],
        [5, 37],
    ],
    tails: [
        [8, 36],
        [36, 38],
        [38, 37],
    ],
    knuckles: [],
    amy: [],
    'e-102': [],
    big: [],
};

/** A story's stages, bosses aside, in the order the story plays them: its action stages in the
 * Emblem Results page's order (which the trial menu's lists share, tools/disc.test.ts), and the
 * stages with no emblems of its character's where the story plays them. Tails' Emerald Coast and
 * Red Mountain flags (progress.h) are left out: his story only passes through an act of each for a
 * scene (script_tails_opening.c, script_tails_shooting2.c), which sets the flag, and neither is in
 * his trial list. */
export function storyStages(c: SaStoryCharacter): number[] {
    const stages = emblemStages(c);
    for (const [after, stage] of STORY_ONLY_STAGES[c]) {
        const at = stages.indexOf(after);
        guard(at >= 0, `${c}'s story has no stage ${after} to put stage ${stage} after`);
        stages.splice(at + 1, 0, stage);
    }
    return stages;
}

/** The event flag a story sets as it clears a stage. Throws for a stage it records no clear of. */
export function storyClearFlagOf(c: SaStoryCharacter, stage: number): number {
    const found = SA_STORY_CLEARS[c].find(([s]) => s === stage);
    guardNotNull(found, `${c}'s story records no clear of stage ${stage}`);
    return found[1];
}

/** A character's emblem for a grade on an action stage. Throws for a stage with none. */
export function stageEmblem(c: SaStoryCharacter, stage: number, grade: SaGrade): number {
    const found = STAGE_EMBLEMS[c].find(([s]) => s === stage);
    if (!found) throw new Error(`${c} has no emblems in stage ${stage}`);
    return found[1] + SA_GRADES.indexOf(grade) * GRADE_BLOCK;
}

/** The mini-games' emblems, A then B (they have no C), by stage: Twinkle Circuit, Sky Chase's
 * two acts, Sand Hill, Hedgehog Hammer. */
export const SA_MINIGAME_EMBLEMS: ReadonlyArray<readonly [number, number, number]> = [
    [35, 96, 101],
    [36, 97, 102],
    [37, 98, 103],
    [38, 99, 104],
    [0, 100, 105],
];
/** The Chao Race's emblems, one per race, in race order. */
export const SA_RACE_EMBLEMS: readonly number[] = [106, 107, 108, 109, 110];
/** Each story's emblem, given as its credits end, and the last story's. */
export const SA_STORY_EMBLEMS: Readonly<Record<SaStoryCharacter | 'last', number>> = {
    sonic: 111,
    tails: 112,
    knuckles: 113,
    amy: 114,
    'e-102': 115,
    big: 116,
    last: 117,
};

/** A character's stage mission in Missions, by its id: its C, B and A emblems as steps. */
export const stageMissionId = (c: SaStoryCharacter, stage: number): string => `emblems-${c}-${stage}`;
/** One grade's step in a stage mission, by its id. */
export const stageStepId = (c: SaStoryCharacter, stage: number, grade: SaGrade): string => `emblem-${c}-${stage}-${grade}`;

/** A grade's step text as Missions shows it: "A: Clear it in under 1:05." */
export const gradeStepText = (grade: SaGrade, goal: string): string => `${grade}: ${goal}`;

/** The goal in a grade's step text, the grade taken off: what the AI is told the grade asks. A
 * text without the grade first (a label built for another grade) is a bug. */
export function gradeStepGoal(grade: SaGrade, text: string): string {
    const prefix = gradeStepText(grade, '');
    guard(text.startsWith(prefix), () => `sonic-adventure: step text "${text}" doesn't start with "${prefix}"`);
    return text.slice(prefix.length);
}

/** What each grade asks of a character on an action stage (hud.c's mission_check_action, the
 * US branch), in plain words: a run wins only the next grade it lacks, C first. */
export function gradeGoal(character: SaStoryCharacter, grade: SaGrade): string {
    switch (grade) {
        case 'C':
            return 'Clear the stage.';
        case 'B':
            if (character === 'knuckles') return 'Clear it without taking a hint.';
            if (character === 'big') return 'Catch a fish weighing 1000 or more.';
            return 'Clear it with 50 rings or more.';
        case 'A':
            if (character === 'tails') return 'Win the race against a faster rival.';
            if (character === 'big') return 'Catch a fish weighing 2000 or more.';
            if (character === 'e-102') return 'Clear it with more time left than the target.';
            return "Clear it inside the stage's target time.";
    }
}

/** The characters whose story plays a stage, or undefined for one no story does (a field, a garden, a
 * mini-game of its own). By the stories' stages, not their clear flags: Tails has flags for stages
 * his story only passes through for a scene. */
export function stageCharacters(stage: number): readonly SaStoryCharacter[] | undefined {
    const who = SA_STORY_CHARACTERS.filter(c => storyStages(c).includes(stage));
    return who.length > 0 ? who : undefined;
}

/** Inventory's item ids: a character, held while playable; an upgrade, held once taken. */
export const characterItemId = (c: SaStoryCharacter): string => `character-${c}`;
export const upgradeItemId = (name: string): string => `upgrade-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

/** Each item and the event flag that says it's held. */
export const SA_ITEM_FLAGS: ReadonlyArray<readonly [string, number]> = [
    ...SA_STORY_CHARACTERS.map(c => [characterItemId(c), playableFlag(c)] as const),
    ...SA_UPGRADES.map(u => [upgradeItemId(u.name), u.flag] as const),
];
