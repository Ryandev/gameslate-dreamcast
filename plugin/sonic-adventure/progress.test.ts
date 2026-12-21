import { describe, expect, it } from 'vitest';
import {
    emblemStages,
    gradeGoal,
    playableFlag,
    SA_GRADES,
    SA_ITEM_FLAGS,
    SA_MINIGAME_EMBLEMS,
    SA_RACE_EMBLEMS,
    SA_STORY_CHARACTERS,
    SA_STORY_CLEARS,
    SA_STORY_EMBLEMS,
    stageEmblem,
    storyClearFlag,
} from './progress.js';

describe('emblemStages', () => {
    it("SA-11: lists each character's stages with emblems in the Emblem Results page's order, not by stage number", () => {
        /* Emerald Coast, Windy Valley, Casinopolis, Ice Cap, Twinkle Park, ... Final Egg */
        expect(emblemStages('sonic')).toEqual([1, 2, 9, 8, 3, 4, 5, 6, 7, 10]);
        expect(emblemStages('tails')).toEqual([2, 9, 8, 6, 4]);
        expect(emblemStages('knuckles')).toEqual([4, 9, 5, 7, 6]);
        expect(emblemStages('amy')).toEqual([3, 12, 10]);
        expect(emblemStages('e-102')).toEqual([10, 1, 2, 5, 12]);
        expect(emblemStages('big')).toEqual([3, 8, 1, 12]);
    });
});

describe('stageEmblem', () => {
    it.each([
        ["Sonic's first stage, A: the first number", 'sonic', 1, 'A', 0],
        ["Sonic's last, C: two blocks of 32 on", 'sonic', 10, 'C', 73],
        ["Tails' first, after Sonic's ten", 'tails', 2, 'A', 10],
        ["Knuckles' Casinopolis, B", 'knuckles', 9, 'B', 32 + 19],
        ["E-102's Hot Shelter", 'e-102', 12, 'A', 27],
        ["Big's Hot Shelter, C: the last action emblem", 'big', 12, 'C', 95],
    ] as const)('%s', (_, c, stage, grade, n) => {
        expect(stageEmblem(c, stage, grade)).toBe(n);
    });

    it('refuses a stage the character has no emblems in', () => {
        expect(() => stageEmblem('tails', 1, 'A')).toThrow(/no emblems in stage 1/);
    });

    it('numbers the action stages 0 to 95, each once, A before B before C', () => {
        const all = SA_STORY_CHARACTERS.flatMap(c => emblemStages(c).flatMap(stage => SA_GRADES.map(g => stageEmblem(c, stage, g))));
        expect([...all].sort((x, y) => x - y)).toEqual([...Array(96).keys()]);
    });
});

describe('the other emblems', () => {
    it('each sit where the save keeps them', () => {
        expect(SA_MINIGAME_EMBLEMS[0]).toEqual([35, 96, 101]);
        expect(SA_MINIGAME_EMBLEMS[4]).toEqual([0, 100, 105]);
        expect(SA_RACE_EMBLEMS[0]).toBe(106);
        expect(SA_STORY_EMBLEMS.sonic).toBe(111);
        expect(SA_STORY_EMBLEMS['e-102']).toBe(115);
        expect(SA_STORY_EMBLEMS.last).toBe(117);
    });

    it('follow the action stages: mini-games, the Chao Race, the stories, each once, up to 117', () => {
        const rest = [...SA_MINIGAME_EMBLEMS.flatMap(([, a, b]) => [a, b]), ...SA_RACE_EMBLEMS, ...Object.values(SA_STORY_EMBLEMS)];
        expect([...rest].sort((x, y) => x - y)).toEqual([...Array(22).keys()].map(i => 96 + i));
    });
});

describe('the flags', () => {
    it("are progress.h's, in the story characters' order", () => {
        expect(playableFlag('sonic')).toBe(65);
        expect(playableFlag('big')).toBe(70);
        expect(storyClearFlag('e-102')).toBe(76);
        expect(SA_ITEM_FLAGS).toContainEqual(['character-amy', 68]);
        expect(SA_ITEM_FLAGS).toContainEqual(['upgrade-crystal-ring', 142]);
    });
});

describe('SA_STORY_CLEARS', () => {
    it("runs each story's flags on from its first, in table order (progress.h)", () => {
        const firsts = { sonic: 166, tails: 225, knuckles: 287, amy: 342, 'e-102': 411, big: 469 };
        for (const c of SA_STORY_CHARACTERS) {
            const flags = SA_STORY_CLEARS[c].map(([, flag]) => flag);
            expect(flags, c).toEqual(flags.map((_, i) => firsts[c] + i));
        }
        expect(SA_STORY_CLEARS.tails).toContainEqual([38, 230]);
        expect(SA_STORY_CLEARS['e-102']).toContainEqual([24, 416]);
    });
});

describe('gradeGoal', () => {
    it.each([
        ['sonic', 'C', 'Clear the stage.'],
        ['amy', 'B', 'Clear it with 50 rings or more.'],
        ['knuckles', 'B', 'Clear it without taking a hint.'],
        ['big', 'B', 'Catch a fish weighing 1000 or more.'],
        ['big', 'A', 'Catch a fish weighing 2000 or more.'],
        ['tails', 'A', 'Win the race against a faster rival.'],
        ['e-102', 'A', 'Clear it with more time left than the target.'],
        ['sonic', 'A', "Clear it inside the stage's target time."],
        ['knuckles', 'A', "Clear it inside the stage's target time."],
    ] as const)('%s %s', (c, grade, text) => {
        expect(gradeGoal(c, grade)).toBe(text);
    });
});
