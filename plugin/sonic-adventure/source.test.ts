import { Bytes } from '@mabelguide/sdk';
import type { GameMemory } from '@mabelguide/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { SA_ADVERTISE as A, SA_BOSS_TASKS, SA_LIFE_GAUGE, SA_LIFE_GAUGES, SA_SAVE, SA_SYMBOLS as S, SA_TASK, SA_TASK_WORK } from './addresses.js';
import { SA_ALL_GROUPS } from './evidence.js';
import { fakeSaMemory, fakeSaRam, MENUS_TASK, MENUS_WORK, PLAYER_TASK, TASK_WORKS, TASKS, type FakeSaRam } from './fixtures/fake-ram.js';
import { ramAddress, readSaRaw, SA_CHARACTERS, saPhase, saSource, saState, saTimeMs } from './source.js';
import { saRoomId } from './rooms.js';
import { SA_STORIES, storyPlace, toldCounter } from './story.js';

const raw = (values: FakeSaRam) => {
    const read = readSaRaw(fakeSaMemory(fakeSaRam(values)));
    if (!read) throw new Error('no read');
    return read;
};
/** Every story at its start, none being played, as the fake RAM's zeros say (story.test.ts). */
const UNTOLD = Object.fromEntries(SA_STORIES.map(s => [toldCounter(s), storyPlace(0, 0)]));
const stateOf = (values: FakeSaRam) => saState(raw(values), 1, SA_ALL_GROUPS);

describe('saPhase', () => {
    it.each([
        ['the boot', { gameMode: 0 }, 'loading'],
        ['the SEGA logo', { gameMode: 1 }, 'title'],
        ['the way to the stage select', { gameMode: 2 }, 'title'],
        ['the stage select', { gameMode: 3 }, 'menu'],
        ['an action stage', { gameMode: 4 }, 'in_stage'],
        ['an adventure field', { gameMode: 5 }, 'in_stage'],
        ['a movie (the opening)', { gameMode: 8 }, 'cutscene'],
        ['a trial', { gameMode: 9 }, 'in_stage'],
        ['the menus opening', { gameMode: 10 }, 'menu'],
        ['the menus', { gameMode: 11 }, 'menu'],
        ['the memory card notice', { gameMode: 12 }, 'menu'],
        ['the memory card notice running', { gameMode: 13 }, 'menu'],
        ['the summary', { gameMode: 16 }, 'cutscene'],
        ['the summary running', { gameMode: 17 }, 'cutscene'],
        ['how to play', { gameMode: 18 }, 'menu'],
        ['how to play running', { gameMode: 19 }, 'menu'],
        ['the staff roll', { gameMode: 20 }, 'cutscene'],
        ['the staff roll running', { gameMode: 21 }, 'cutscene'],
        ['the PAL choice', { gameMode: 22 }, 'menu'],
        ['the PAL choice running', { gameMode: 23 }, 'menu'],
        ['the logo wait', { gameMode: 24 }, 'loading'],
        ['the logo start', { gameMode: 25 }, 'loading'],
        ['an event in a stage', { gameMode: 5, hudHidden: -1 }, 'cutscene'],
        ['the menus with a hidden HUD left over', { gameMode: 11, hudHidden: -1 }, 'menu'],
        ['the title with a hidden HUD left over', { gameMode: 2, hudHidden: -1 }, 'title'],
        ['an attract demo, a stage played by recorded pads', { gameMode: 4, demoPlaying: 1 }, 'title'],
        /* enum screen (modules/advertise/screen.h): 6 the card screen, the game's title; 7 mode
         * select; 3 a trial's stage list; 11 Emblem Results; 14 to 16 the menus closing */
        ['the title screen, which the menus draw', { gameMode: 11, menuScreen: 6 }, 'title'],
        ['the title fading out to a demo', { gameMode: 11, menuScreen: 14, lastScreen: 6 }, 'title'],
        ['the title closed, its demo on the way', { gameMode: 11, menuScreen: 15, lastScreen: 6 }, 'title'],
        ['the title done', { gameMode: 11, menuScreen: 16, lastScreen: 6 }, 'title'],
        ['mode select, over the title', { gameMode: 11, menuScreen: 7 }, 'menu'],
        ["a trial's stage list", { gameMode: 11, menuScreen: 3 }, 'menu'],
        ['Emblem Results', { gameMode: 11, menuScreen: 11 }, 'menu'],
        ['the stage list closing into a trial', { gameMode: 11, menuScreen: 14, lastScreen: 3 }, 'menu'],
        ['the title going on to mode select', { gameMode: 11, menuScreen: 7, lastScreen: 6 }, 'menu'],
        ['mode select going back to the title', { gameMode: 11, menuScreen: 6, lastScreen: 7 }, 'title'],
        ['the last screen before the closing ones, after the title', { gameMode: 11, menuScreen: 13, lastScreen: 6 }, 'menu'],
        ['a screen past the closing ones, after the title', { gameMode: 11, menuScreen: 17, lastScreen: 6 }, 'menu'],
        ['the menus opening, their task not read yet', { gameMode: 10, menuScreen: 6 }, 'menu'],
    ])('SA-01: reads %s', (_, values, phase) => {
        expect(saPhase(raw(values))).toBe(phase);
    });

    it('SA-01: says a game mode the game has no such value for, rather than guess', () => {
        expect(() => saPhase(raw({ gameMode: 6 }))).toThrow(/game_mode 6 is no mode/);
    });

    it('SA-01: reads the menus\' screen only while the menus run: another mode\'s bytes there are no task', () => {
        expect(raw({ gameMode: 9, menusPointer: 0xbf2061d8 }).menuScreen).toBeNull();
        expect(raw({ gameMode: 11, menuScreen: 3 }).menuScreen).toBe(3);
    });

    it.each([
        ['no task', { menusPointer: 0 }, /the menus run with no advertise_task/],
        ['a task outside main RAM', { menusPointer: 0xbf2061d8 }, /advertise_task 0xbf2061d8 is outside main RAM/],
        ['a task whose work is outside main RAM', { menusExtra: 0xbf2061d8 }, /advertise_task's extra 0xbf2061d8 is outside main RAM/],
    ])('SA-01: says the menus run with %s, rather than guess the screen', (_, values, error) => {
        expect(() => raw({ gameMode: 11, ...values })).toThrow(error);
    });

    it.each([
        ['cleared', 0],
        ['left pointing outside RAM', 0xbf2061d8],
    ])('SA-01: reads nothing, rather than throw, when the menus end mid-read: their task %s and game_mode moved on', (_, menusPointer) => {
        const memory = fakeSaMemory(fakeSaRam({ gameMode: 11, menusPointer }));
        let modeReads = 0;
        /* the first game_mode read sees the menus; by the next, the game has left them for a trial */
        const left = new Bytes(new Uint8Array([9, 0, 0, 0]));
        const torn: GameMemory = {
            ...memory,
            read: (address, length) => (address === BigInt(S.game_mode) && modeReads++ > 0 ? left : memory.read(address, length)),
        };
        expect(readSaRaw(torn)).toBeNull();
        /* the same pointer with the game still in the menus is a misread */
        expect(() => readSaRaw(memory)).toThrow(/advertise_task/);
    });

    it('says a demo flag that is no Bool', () => {
        expect(() => raw({ demoPlaying: 2 })).toThrow(/demo_playing 2 isn't a Bool/);
    });

    it('says a last story flag that is no Bool', () => {
        expect(() => raw({ lastStory: 0x100 })).toThrow(/last_story 256 isn't a Bool/);
    });
});

describe('saState', () => {
    it('SA-02: names the stage, act, character and HUD in a stage', () => {
        const state = stateOf({
            stage: 1,
            act: 1,
            character: 2,
            rings: 42,
            lives: 5,
            minutes: 1,
            seconds: 2,
            frames: 30,
            score: 1200,
        });
        expect(state).toMatchObject({
            phase: 'in_stage',
            locationId: 'emerald-coast',
            variant: 'tails',
        });
        /* an action stage's HUD draws no score: the game keeps it for the results alone */
        expect(state.counters).toEqual({ act: 2, rings: 42, 'lives-tails': 5, time: 62_500, emblems: 0, ...UNTOLD });
    });

    /* hud.c's hud_draw_timer: a board run (board.c's board_active) draws the score in the clock's
     * place when the Trial menu's last pick is a mini game */
    it.each([
        ['Sand Hill picked as a mini game', { gameMode: 9, stage: 38 }, 1, 'score'],
        ['Sand Hill picked as an action stage', { gameMode: 9, stage: 38 }, 0, 'time'],
        ['Sand Hill in the story, a mini game picked before', { gameMode: 4, stage: 38 }, 1, 'score'],
        ["Ice Cap's board act picked as a mini game", { gameMode: 9, stage: 8, act: 2 }, 1, 'score'],
        ["Ice Cap's board act in a trial of the stage", { gameMode: 9, stage: 8, act: 2 }, 0, 'time'],
        ["Ice Cap's board act in the story", { gameMode: 4, stage: 8, act: 2 }, 1, 'time'],
        ["Ice Cap's first act in a mini game's trial", { gameMode: 9, stage: 8, act: 0 }, 1, 'time'],
        ['Emerald Coast after a mini game', { gameMode: 9, stage: 1 }, 1, 'time'],
    ])('SA-02: shows the score or the clock as the HUD does: %s', (_, values, menuTrial, shown) => {
        const state = stateOf({ ...values, menuTrial, score: 10, seconds: 3 });
        expect(state.counters).toBeDefined();
        expect(Object.keys(state.counters ?? {}).filter(k => k === 'score' || k === 'time')).toEqual(
            [shown],
        );
        if (shown === 'score') expect(state.counters?.['score']).toBe(10);
        else expect(state.counters?.['time']).toBe(3000);
    });

    it.each([
        ['the title', { gameMode: 2 }],
        ['the title screen in the menus', { gameMode: 11, menuScreen: 6 }],
        ['an attract demo', { gameMode: 4, demoPlaying: 1 }],
        ['the opening movie', { gameMode: 8 }],
    ])("SA-02: puts %s in the menus, with nothing of a stage's", (_, values) => {
        const state = stateOf(values);
        expect(state.locationId).toBe('menus');
        expect(state.counters).toBeUndefined();
        expect(state.variant).toBeUndefined();
    });

    it('SA-01: sends the title screen as the title, in the menus', () => {
        expect(stateOf({ gameMode: 11, menuScreen: 6 })).toMatchObject({ phase: 'title', locationId: 'menus' });
        expect(stateOf({ gameMode: 11, menuScreen: 7 })).toMatchObject({ phase: 'menu', locationId: 'menus' });
    });

    it('keeps a stage’s own event in that stage', () => {
        expect(stateOf({ gameMode: 5, stage: 26, hudHidden: -1 })).toMatchObject({
            phase: 'cutscene',
            locationId: 'station-square',
        });
    });

    it('SA-02: leaves out what no evidence ships yet: unknown, not 0', () => {
        const state = saState(raw({ rings: 7 }), 1, new Set());
        expect(state.counters).toEqual({ act: 1 });
        /* a board mini game, where the score would show */
        const board = raw({ gameMode: 9, stage: 38, menuTrial: 1, score: 10, rings: 7 });
        expect(saState(board, 1, new Set()).counters).toEqual({ act: 1 });
        expect(state.variant).toBeUndefined();
    });

    it.each([
        ['an adventure field, where the clock stops', { gameMode: 5, stage: 26 }],
        ['a Chao garden', { gameMode: 5, stage: 39 }],
        ['Sky Chase, which draws no clock', { stage: 36 }],
        ['Big, who has no clock', { stage: 12, character: 7 }],
    ])('SA-02: leaves out the time and act where the HUD draws neither: %s', (_, values) => {
        const counters = stateOf({ ...values, minutes: 5, act: 3 }).counters;
        expect(counters).not.toHaveProperty('time');
        expect(counters).toHaveProperty('rings');
    });

    it("SA-07: sends the played save's emblem bits and the event flags, for the pins", () => {
        /* the saves seeded apart, so the test tells which one was read */
        const first = Array.from({ length: SA_SAVE.emblem_bytes }, (_, i) => i + 1);
        const second = Array.from({ length: SA_SAVE.emblem_bytes }, (_, i) => 0x80 | i);
        const state = stateOf({ gameMode: 5, stage: 33, saveSlot: 1, saveEmblems: [first, second], events: { 142: 1, 511: 2 } });
        expect(state.flagSets).toBeDefined();
        expect(state.flagSets?.['emblems']).toEqual(second);
        const events = state.flagSets?.['events'] ?? [];
        expect(events).toHaveLength(512);
        expect(events[142]).toBe(1);
        expect(events[511]).toBe(2);
        expect(events.filter(b => b !== 0)).toHaveLength(2);
    });

    it('SA-07: leaves the emblems and event flags out until their evidence ships', () => {
        const state = saState(raw({ saveEmblems: [[1]], events: { 1: 1 } }), 1, new Set(['position']));
        expect(state.locationId).toBe('emerald-coast');
        expect(state.flagSets).toBeUndefined();
        const emblemsOnly = saState(raw({ saveEmblems: [[1]], events: { 1: 1 } }), 1, new Set(['emblems']));
        expect(Object.keys(emblemsOnly.flagSets ?? {})).toEqual(['emblems']);
        const eventsOnly = saState(raw({ saveEmblems: [[1]], events: { 1: 1 } }), 1, new Set(['events']));
        expect(Object.keys(eventsOnly.flagSets ?? {})).toEqual(['events']);
    });

    it.each([
        ['the last story', 1, true],
        ['any other story or a trial', 0, false],
    ])('SA-07: sends whether the last story plays, for the pins: %s', (_, lastStory, flag) => {
        const state = stateOf({ gameMode: 5, stage: 26, character: 0, lastStory });
        expect(state.locationId).toBe('station-square');
        expect(state.flags).toEqual({ 'last-story': flag });
    });

    it('SA-07: leaves the last story out until its group ships, and in the menus', () => {
        expect(saState(raw({ gameMode: 5, stage: 26, lastStory: 1 }), 1, new Set(['events'])).flags).toEqual({});
        expect(stateOf({ gameMode: 11, lastStory: 1 }).flags).toEqual({});
    });

    it('SA-08: counts every emblem bit of the played save, as the game counts them', () => {
        const first = [0xff, 0xff];
        const second = [0b1011, 0, 0, 0x80, ...Array.from({ length: 12 }, () => 0), 0x01];
        const state = stateOf({ saveSlot: 1, saveEmblems: [first, second] });
        expect(state.counters?.['emblems']).toBe(5);
    });

    it('SA-08: holds the characters playable and the upgrades taken as their event flags say', () => {
        /* Sonic and Amy playable (65, 68), the Crystal Ring taken (142, a byte of 2), the Long Hammer not */
        const state = stateOf({ events: { 65: 1, 68: 1, 142: 2, 349: 1 } });
        expect(state.inventory).toEqual(['character-sonic', 'character-amy', 'upgrade-crystal-ring']);
    });

    it('SA-08: leaves out the count and the items until their groups ship', () => {
        const state = saState(raw({ saveEmblems: [[1]], events: { 65: 1 } }), 1, new Set(['position']));
        expect(state.locationId).toBe('emerald-coast');
        expect(state.counters).not.toHaveProperty('emblems');
        expect(state.inventory).toBeUndefined();
        const eventsOnly = saState(raw({ saveEmblems: [[1]], events: { 65: 1 } }), 1, new Set(['events']));
        expect(eventsOnly.inventory).toEqual(['character-sonic']);
        expect(eventsOnly.counters).not.toHaveProperty('emblems');
        const emblemsOnly = saState(raw({ saveEmblems: [[1]], events: { 65: 1 } }), 1, new Set(['emblems']));
        expect(emblemsOnly.inventory).toBeUndefined();
        expect(emblemsOnly.counters?.['emblems']).toBe(1);
    });

    it('says a save_slot that names no save', () => {
        expect(() => raw({ saveSlot: SA_SAVE.count })).toThrow(/save_slot 3/);
        expect(() => raw({ saveSlot: -1 })).toThrow(/save_slot -1/);
    });

    it('names no act in a field, where act_current is its area', () => {
        expect(stateOf({ gameMode: 5, stage: 26, act: 3 }).counters).not.toHaveProperty('act');
        expect(stateOf({ stage: 12, character: 7, act: 1 }).counters).toMatchObject({ act: 2 });
        expect(stateOf({ stage: 38 }).counters).toMatchObject({ act: 1, time: 0 });
    });

    it("doesn't read the score where the HUD draws none: the results' tally is unchecked", () => {
        const counters = stateOf({ gameMode: 9, stage: 1, menuTrial: 1, score: -5 }).counters;
        expect(counters).toBeDefined();
        expect(counters).not.toHaveProperty('score');
    });

    it.each([
        ['a game over', { lives: -1 }, { 'lives-sonic': -1 }],
        ['the eighth act', { act: 7 }, { act: 8 }],
        ['the HUD clock at its last minute', { minutes: 99 }, { time: 5_940_000 }],
    ])('reads %s, the edge of its range', (_, values, counters) => {
        expect(stateOf(values).counters).toMatchObject(counters);
    });

    /* the maintainer, 2026-12-17: "if they have stats above 999 show it" */
    it.each([
        ['negative rings', { rings: -1 }, { rings: -1 }],
        ['lives below a game over', { lives: -2 }, { 'lives-sonic': -2 }],
        ['lives at the Sint8 floor', { lives: -128 }, { 'lives-sonic': -128 }],
        /* lives are a Sint8 (addresses.ts): a hack's byte 0xC8 is the game's -56, not 200 */
        ['lives at the byte 0xC8', { lives: 0xc8 }, { 'lives-sonic': -56 }],
        ['a clock past 99 minutes', { minutes: 100 }, { time: 6_000_000 }],
        ['a clock past 59 seconds', { seconds: 60 }, { time: 60_000 }],
        ['a clock past 59 frames', { frames: 60 }, { time: 1_000 }],
        ['negative seconds', { seconds: -1 }, { time: -1_000 }],
        ['negative frames', { frames: -1 }, { time: -17 }],
        ['an act past the eighth', { act: 8 }, { act: 9 }],
        ['a negative act', { act: -1 }, { act: 0 }],
        [
            'a negative score where the HUD draws it',
            { gameMode: 9, stage: 38, menuTrial: 1, score: -5 },
            { score: -5 },
        ],
    ])('SA-04: shows %s as the game holds it', (_, values, counters) => {
        const state = stateOf(values);
        expect(state).not.toBeNull();
        expect(state.counters).toMatchObject(counters);
    });

    it.each([
        ['a stage that is none', 11],
        ['a negative stage', -1],
        ['a stage past the table', 99],
    ])('SA-04: shows %s by its number and keeps the rest of the state', (_, stage) => {
        const state = stateOf({ stage, act: 1, character: 2, rings: 7, minutes: 3 });
        expect(state.locationId).toBe(`stage-${stage}`);
        expect(state.variant).toBe('tails');
        /* no act or clock: a stage with no stage has no known kind */
        expect(state.counters).toEqual({ rings: 7, 'lives-tails': 4, emblems: 0, ...UNTOLD });
    });

    it('SA-04: shows a character that is none by its number, keeping the rest of the state', () => {
        const state = stateOf({ stage: 1, character: 8, rings: 7, lives: 3 });
        expect(state).not.toBeNull();
        expect(state.locationId).toBe('emerald-coast');
        expect(state).not.toHaveProperty('variant');
        /* no face for a number that is no character: the plain lives, which draw none (SA-14) */
        expect(state.counters).toMatchObject({ character: 8, rings: 7, lives: 3 });
        expect(Object.keys(state.counters ?? {}).filter(k => k.startsWith('lives'))).toEqual(['lives']);
    });

    it.each(SA_CHARACTERS.map((c, i) => [c, i] as const))("SA-14: counts %s's lives as theirs, beside their face", (c, character) => {
        const state = stateOf({ stage: 1, character, lives: 6 });
        expect(state.variant).toBe(c);
        expect(state.counters).toMatchObject({ [`lives-${c}`]: 6 });
        expect(Object.keys(state.counters ?? {}).filter(k => k.startsWith('lives'))).toEqual([`lives-${c}`]);
    });

    it('SA-14: counts the lives as plain lives when the character group is off', () => {
        const state = saState(raw({ gameMode: 4, stage: 1, character: 2, lives: 6 }), 0, new Set(['lives']));
        expect(state.counters).toEqual({ act: 1, lives: 6 });
    });

    it('SA-04: sends a character the game has by name only, not by its number too', () => {
        const state = stateOf({ stage: 1, character: 2 });
        expect(state).not.toBeNull();
        expect(state.variant).toBe('tails');
        expect(state.counters).not.toHaveProperty('character');
    });

    it('says a Trial menu pick that is none: it decides what the HUD draws, not a player value', () => {
        expect(() => stateOf({ menuTrial: 2 })).toThrow(/menu_state.trial 2 is no Trial menu pick/);
    });
});

describe('saPosition', () => {
    it('SA-06: puts player 1 where their task work says, facing its yaw, on the act’s layer', () => {
        const state = stateOf({ stage: 4, act: 2, x: -120.5, y: 30.25, z: 4000, yaw: 0x4000 });
        expect(state).not.toBeNull();
        expect(state.position).toEqual({
            x: -120.5,
            y: 30.25,
            z: 4000,
            headingDeg: 90,
            roomId: saRoomId(4, 2),
        });
    });

    it.each([
        ['a whole turn and more, as the game lets ang.y run', 0x10000 + 0x2000, 45],
        ['a negative angle', -0x4000, 270],
        ['facing ahead', 0, 0],
    ])('SA-06: turns %s into degrees within one turn', (_, yaw, deg) => {
        expect(stateOf({ yaw }).position?.headingDeg).toBe(deg);
    });

    it.each([
        ['no player in the slot (a load)', { playerPointer: 0 }],
        ['Sky Chase, which has no land to draw', { stage: 36 }],
        ['the menus', { gameMode: 10, stage: 1 }],
        ['an attract demo, which is not the player', { demoPlaying: 1 }],
        ['an act the stage has no land for', { stage: 1, act: 5 }],
    ])('SA-06: sends no position for %s', (_, values) => {
        const state = stateOf(values);
        expect(state).not.toBeNull();
        expect(state.position).toBeNull();
    });

    it('SA-06: leaves the position out until its evidence ships', () => {
        expect(saState(raw({ x: 5 }), 1, new Set()).position).toBeNull();
    });

    it('SA-06: follows a pointer through any mirror of main RAM', () => {
        expect(ramAddress(0x0c500000)).toBe(PLAYER_TASK);
        expect(ramAddress(0xac500000)).toBe(PLAYER_TASK);
        expect(stateOf({ playerPointer: 0xac500000, x: 7 }).position?.x).toBe(7);
    });

    it.each([0x00001000, 0x0d000000, 0x8b000000])('SA-06: refuses a player pointer 0x%s outside main RAM', pointer => {
        expect(() => raw({ playerPointer: pointer })).toThrow(/outside main RAM/);
    });
});

describe('saTimeMs', () => {
    it("turns the HUD's frames into whole milliseconds", () => {
        expect(saTimeMs(raw({ minutes: 99, seconds: 59, frames: 59 }).hud)).toBe(5_999_983);
        /* the HUD truncates: 1 frame is 16 ms, not 17 */
        expect(saTimeMs(raw({ frames: 1 }).hud)).toBe(16);
    });
});

describe('saSource', () => {
    const pollWith = (failAt: bigint | null) => {
        const memory = fakeSaMemory(fakeSaRam());
        return saSource
            .createSession({
                ...memory,
                read: (address, length) =>
                    failAt === null || address === failAt ? null : memory.read(address, length),
            })
            ?.poll();
    };

    it('SA-06: sends where player 1 stands, as shipped', () => {
        const memory = fakeSaMemory(fakeSaRam({ stage: 1, act: 0, x: 12, y: 3, z: -40, yaw: 0x8000 }));
        const state = saSource.createSession(memory)?.poll();
        expect(state).toBeTruthy();
        expect(state?.position).toEqual({ x: 12, y: 3, z: -40, headingDeg: 180, roomId: saRoomId(1, 0) });
    });

    it('SA-07: sends the last story, as shipped', () => {
        const state = saSource.createSession(fakeSaMemory(fakeSaRam({ gameMode: 5, stage: 33, lastStory: 1 })))?.poll();
        expect(state?.flags).toEqual({ 'last-story': true });
    });

    it('SA-07: sends the emblem bits and event flags, as shipped', () => {
        const memory = fakeSaMemory(fakeSaRam({ saveEmblems: [[0, 4]], events: { 9: 1 } }));
        const state = saSource.createSession(memory)?.poll();
        expect(state).toBeTruthy();
        expect(state?.flagSets?.['emblems']?.slice(0, 2)).toEqual([0, 4]);
        expect(state?.flagSets?.['events']?.[9]).toBe(1);
    });

    it('reads nothing while RAM can’t be read', () => {
        expect(pollWith(null)).toBeNull();
    });

    it.each([
        ['the game mode', S.game_mode],
        ['the demo flag', S.demo_playing],
        ['the last story flag', S.last_story],
        ['the stage', S.stage_current],
        ['the character', S.character_current],
        ['the Trial menu pick', S.menu_trial],
        ['the HUD', S.hud],
        ['the player slot', S.player_work],
        ["the player's task work", PLAYER_TASK],
        ['the save slot', S.save_slot],
        ["the played save's emblems", S.saves + SA_SAVE.emblems],
        ['the event flags', S.event_flags],
    ])('reads nothing while %s can’t be read, rather than half a state', (_, address) => {
        expect(pollWith(BigInt(address))).toBeNull();
    });

    it.each([
        ['the menus\' task', A.advertise_task],
        ["the menus' task's extra", MENUS_TASK + A.task_extra],
        ["the menus' work", MENUS_WORK + A.screen],
    ])('SA-01: reads nothing in the menus while %s can’t be read', (_, address) => {
        const memory = fakeSaMemory(fakeSaRam({ gameMode: 11, menuScreen: 6 }));
        const poll = (failAt: number | null) =>
            saSource
                .createSession({ ...memory, read: (a, n) => (a === BigInt(failAt ?? -1) ? null : memory.read(a, n)) })
                ?.poll();
        expect(poll(null)?.phase).toBe('title');
        expect(poll(address)).toBeNull();
    });
});

describe("a boss's health (SA-22)", () => {
    /* from the decomp's symbols.txt, apart from addresses.ts: life_gauge_step; the fights whose
     * gauge is a child, chaos7_fight_step and carrier_step; and some other task */
    const GAUGE = { step: 0x8c0f2228 };
    const OTHER = { step: 0x8c081d4e };
    const CHAOS_7 = 0x0c917300;
    const CARRIER = 0x0c9042a0;
    const EGG_HORNET = 20;
    const fight = { stage: EGG_HORNET, bossHealth: 2, bossUnits: 3 };
    const boss = (values: FakeSaRam) => {
        const c = stateOf(values).counters ?? {};
        return [c['boss-health'], c['boss-health-full']];
    };

    it.each([
        ['alone', { tasks: { 6: [GAUGE] } }],
        ['after other tasks', { tasks: { 6: [OTHER, OTHER, GAUGE] } }],
        ['in a trial', { gameMode: 9, tasks: { 6: [GAUGE] } }],
        ['in a field', { gameMode: 5, tasks: { 6: [GAUGE] } }],
        ["its step in RAM's other mirror", { tasks: { 6: [{ step: 0x0c0f2228 }] } }],
    ])('SA-22: is shown with the full bar while the bar runs: %s', (_, values) => {
        expect(boss({ ...fight, ...values })).toEqual([2, 3]);
    });

    it.each([
        ['no task', {}],
        ['other tasks only', { tasks: { 6: [OTHER] } }],
        ['a bar in a level the game puts none in', { tasks: { 5: [GAUGE], 7: [GAUGE] } }],
        ["a bar that's a child, where the fight has none", { tasks: { 6: [{ ...OTHER, children: [GAUGE] }] } }],
    ])("SA-22: isn't there with %s, though the last fight's health still is", (_, values) => {
        const state = stateOf({ ...fight, ...values });
        expect(state.locationId).toBe('egg-hornet');
        expect([state.counters?.['rings'], ...boss({ ...fight, ...values })]).toEqual([0, undefined, undefined]);
    });

    it.each([
        ['Perfect Chaos', 19, 0, CHAOS_7],
        ['Sky Chase Act 2', 37, 2, CARRIER],
    ])("SA-22: is found under the fight's own task in %s", (_, stage, level, step) => {
        const at = (tasks: FakeSaRam['tasks']) => boss({ stage, bossHealth: 4, bossUnits: 6, tasks });
        expect(at({ [level]: [OTHER, { step, children: [OTHER, GAUGE] }] })).toEqual([4, 6]);
        /* before the bar comes, and with no fight at all */
        expect(at({ [level]: [{ step, children: [OTHER] }] })).toEqual([undefined, undefined]);
        expect(at({ [level]: [{ step }] })).toEqual([undefined, undefined]);
        expect(at({ [level]: [{ ...OTHER, children: [GAUGE] }] })).toEqual([undefined, undefined]);
        expect(at({})).toEqual([undefined, undefined]);
    });

    it.each([
        [3.5, 3.5],
        [0, 0],
        [-1, 0],
    ])('SA-22: reads %f as %f: halves as they are, and below 0 as the empty bar it draws', (held, shown) => {
        expect(boss({ ...fight, bossHealth: held, tasks: { 6: [GAUGE] } })[0]).toBe(shown);
    });

    it("SA-22: isn't read in the menus, nor told of in a demo", () => {
        expect(raw({ ...fight, gameMode: 11, tasks: { 6: [GAUGE] } }).lifeGauge).toBeNull();
        expect(stateOf({ ...fight, demoPlaying: 1, tasks: { 6: [GAUGE] } }).counters).toBeUndefined();
    });

    /* a bar of its own, and one under the fight's task: a task before each */
    const OWN = { ...fight, tasks: { 6: [OTHER, OTHER, GAUGE] } };
    const UNDER = { ...fight, stage: 19, tasks: { 0: [OTHER, { step: CHAOS_7, children: [OTHER, GAUGE] }] } };
    /* the fake tasks sit one after another, a chain before its children */
    const taskAt = (n: number) => TASKS + SA_TASK.bytes * (n + 1);

    it.each([
        ['of its own', OWN, 1],
        ["under the fight's task: the level", UNDER, 0],
        ["under the fight's task: its children", UNDER, 2],
    ])('SA-22: gives no sample for tasks read as the game relinked them (a bar %s)', (_, values, n) => {
        const sample = (edit: (view: DataView, at: number) => void) => {
            const ram = fakeSaRam(values);
            edit(new DataView(ram.buffer), taskAt(n) - 0x8c000000);
            return readSaRaw(fakeSaMemory(ram));
        };
        expect(sample(() => {})?.lifeGauge?.length).toBe(SA_LIFE_GAUGE.bytes);
        /* the task leading to itself, or out of RAM */
        expect(sample((v, at) => v.setUint32(at + SA_TASK.next, taskAt(n), true))).toBeNull();
        expect(sample((v, at) => v.setUint32(at + SA_TASK.next, 0xbf2061d8, true))).toBeNull();
        /* the task freed: its step cleared, its next the pool's end */
        expect(
            sample((v, at) => {
                v.setUint32(at + SA_TASK.next, 0, true);
                v.setUint32(at + SA_TASK.step, 0, true);
            }),
        ).toBeNull();
    });

    it.each([
        ['of its own', OWN, 6, 3],
        ["under the fight's task", UNDER, 0, 4],
    ])('SA-22: gives no sample when any read of the tasks or the bar fails (a bar %s)', (_, values, level, tasks) => {
        const memory = fakeSaMemory(fakeSaRam(values));
        const reads = [S.task_levels + level * 4, ...Array.from({ length: tasks }, (_t, n) => taskAt(n)), S.life_gauge];
        for (const blocked of reads) {
            let met = 0;
            const failing: GameMemory = { ...memory, read: (a, n) => (a === BigInt(blocked) ? (met++, null) : memory.read(a, n)) };
            expect(readSaRaw(failing), `0x${blocked.toString(16)}`).toBeNull();
            expect(met, `0x${blocked.toString(16)}`).toBeGreaterThan(0);
        }
    });

    it('SA-22: finds the bar behind a hundred other tasks', () => {
        expect(boss({ ...fight, tasks: { 6: [...Array.from({ length: 100 }, () => OTHER), GAUGE] } })).toEqual([2, 3]);
    });

    it('SA-22: is found in every stage whose code makes the bar a task of its own, and looked for in no other', () => {
        /* life_gauge_create's callers in the decomp's modules, apart from addresses.ts */
        const own = [2, 5, 12, 15, 16, 17, 18, 20, 21, 22, 23, 24, 25];
        const stages = Array.from({ length: 43 }, (_, i) => i);
        expect(stages.filter(stage => raw({ stage, tasks: { 0: [GAUGE], 2: [GAUGE], 6: [GAUGE] } }).lifeGauge)).toEqual(own);
    });

    it("SA-22: isn't shown while an event hides the HUD, as the game draws no bar then", () => {
        expect(boss({ ...OWN, hudHidden: 0 })).toEqual([2, 3]);
        expect(boss({ ...OWN, hudHidden: -1 })).toEqual([undefined, undefined]);
    });

    it('SA-22: goes out as shipped, and only while its group is tracked', () => {
        const polled = saSource.createSession(fakeSaMemory(fakeSaRam(OWN)))?.poll();
        expect(polled?.counters).toMatchObject({ 'boss-health': 2, 'boss-health-full': 3 });
        expect(saState(raw(OWN), 1, new Set(['rings'])).counters).toEqual({ act: 1, rings: 0 });
    });

    it("SA-22: reads where the decomp's symbols.txt and struct task say", () => {
        expect([S.task_levels, S.life_gauge + SA_LIFE_GAUGE.health, S.life_gauge + SA_LIFE_GAUGE.units]).toEqual([0x8c79f04c, 0x8c7a50e8, 0x8c7a50f4]);
        /* next, prev, parent, child, step: a pointer each */
        expect([SA_TASK.next, SA_TASK.child, SA_TASK.step]).toEqual([0, 12, 16]);
    });
});

describe('the boss on the Map (SA-33)', () => {
    /* apart from addresses.ts: each fight's stage, act, the level and step of the boss's task (the
     * decomp's task_create calls and symbols.txt), and the name the app gives it */
    const GAUGE = { step: 0x8c0f2228 };
    const OTHER = { step: 0x8c081d4e, work: [7, 7, 7] as const };
    const CHAOS_7 = 0x0c917300;
    const FIGHTS = [
        [2, 2, 3, 0x0c902a72, 'E-103 Delta'],
        [5, 2, 3, 0x0c902200, 'E-104 Epsilon'],
        [12, 2, 2, 0x0c9153ea, 'E-105 Zeta'],
        [15, 0, 2, 0x0c9023ce, 'Chaos 0'],
        [16, 0, 2, 0x0c902ed6, 'Chaos 2'],
        [17, 0, 1, 0x0c900e20, 'Chaos 4'],
        [18, 1, 2, 0x0c902598, 'Chaos 6'],
        [20, 0, 1, 0x0c9006c0, 'Egg Hornet'],
        [21, 0, 1, 0x0c900c00, 'Egg Walker'],
        [22, 0, 1, 0x0c900980, 'Egg Viper'],
        [23, 0, 2, 0x0c902740, 'ZERO'],
        [24, 0, 2, 0x0c90140a, 'E-101 Beta'],
        [25, 0, 2, 0x0c902ec0, 'E-101 Mk. II'],
    ] as const;
    const AT = [120.5, -3.25, 840] as const;
    const HORNET = { step: 0x0c9006c0, work: AT };
    const fight = (over: FakeSaRam = {}): FakeSaRam => ({ stage: 20, bossHealth: 2, bossUnits: 3, tasks: { 1: [OTHER, HORNET], 6: [GAUGE] }, ...over });
    const chaos7 = (over: FakeSaRam = {}): FakeSaRam => ({
        stage: 19,
        bossHealth: 4,
        bossUnits: 6,
        tasks: { 0: [OTHER, { step: CHAOS_7, work: [1, 1, 1], children: [GAUGE, OTHER, { step: 0x0c916560, work: AT }] }] },
        ...over,
    });

    it.each(FIGHTS)('SA-33: stage %i, act %i: is where its own task stands, named, a boss, with its health', (stage, act, level, step, label) => {
        const { enemies } = stateOf({ stage, act, bossHealth: 2, bossUnits: 3, tasks: { [level]: [OTHER, { step, work: AT }], 6: [GAUGE] } });
        expect(enemies).toEqual([{ id: expect.stringMatching(/^boss-/), label, x: 120.5, y: -3.25, z: 840, roomId: saRoomId(stage, act), health: { left: 2, full: 3 }, boss: true }]);
    });

    it("SA-33: finds Perfect Chaos among the fight's own children, and not at a level of its own", () => {
        expect(stateOf(chaos7()).enemies).toMatchObject([{ label: 'Perfect Chaos', x: 120.5, health: { left: 4, full: 6 }, boss: true }]);
        const loose = { 0: [{ step: 0x0c916560, work: AT }, { step: CHAOS_7, children: [GAUGE] }] };
        expect(stateOf(chaos7({ tasks: loose })).enemies).toBeUndefined();
    });

    it('SA-33: covers every fight Ref names, and no stage without a bar', () => {
        expect([...SA_BOSS_TASKS.keys()]).toEqual([...FIGHTS.map(([stage]) => stage as number), 19].sort((a, b) => a - b));
        expect([...SA_LIFE_GAUGES.keys()].filter(stage => !SA_BOSS_TASKS.has(stage))).toEqual([37]);
    });

    it.each([
        ['unhurt', 3, 3],
        ['hurt', 1, 1],
        ['hurt by a half, as E-105 is: the half still left counts as one', 2.5, 3],
        ['beaten, its bar emptying', 0, 0],
        ['beaten past 0', -1, 0],
    ])('SA-33: %s: %f units held are %i left', (_, held, left) => {
        expect(stateOf(fight({ bossHealth: held })).enemies?.[0]?.health).toEqual({ left, full: 3 });
    });

    it('SA-33: a full bar of no units, which only a changed game holds, is left out and the state kept', () => {
        expect(stateOf(fight({ bossUnits: -4 })).enemies?.[0]?.health).toEqual({ left: 2 });
    });

    it.each([
        ['before the fight, its bar not there yet', fight({ tasks: { 1: [HORNET] } })],
        ['with the HUD hidden by an event', fight({ hudHidden: -1 })],
        ['once its task has gone, the bar still emptying', fight({ tasks: { 1: [OTHER], 6: [GAUGE] } })],
        ["with another fight's boss alone", fight({ tasks: { 1: [{ step: 0x0c900c00, work: AT }], 6: [GAUGE] } })],
        ['in Sky Chase, which has no map', { stage: 37, tasks: { 2: [{ step: 0x0c9042a0, work: AT, children: [GAUGE] }] } }],
        ['in an act with no land', fight({ act: 7 })],
        ['in a demo', fight({ demoPlaying: 1 })],
        ['in the menus', fight({ gameMode: 11 })],
    ])('SA-33: no boss is on the Map %s', (_, values) => {
        const state = stateOf(values);
        expect(state.phase).toBeTruthy();
        expect(state.enemies).toBeUndefined();
    });

    it("SA-33: isn't there while its health's group isn't tracked", () => {
        expect(saState(raw(fight()), 1, new Set(['rings'])).enemies).toBeUndefined();
        expect(saSource.createSession(fakeSaMemory(fakeSaRam(fight())))?.poll()?.enemies).toHaveLength(1);
    });

    /* the fake tasks sit one after another, a chain before its children, level by level */
    const taskAt = (n: number) => TASKS + SA_TASK.bytes * (n + 1);
    const workAt = (n: number) => TASK_WORKS + SA_TASK_WORK.bytes * (n + 1);

    it.each([
        ["the boss's level", fight(), S.task_levels + 4],
        ['a task before it', fight(), taskAt(0)],
        ['its own task', fight(), taskAt(1)],
        ['its work', fight(), workAt(1)],
        ["Perfect Chaos's task", chaos7(), taskAt(4)],
        ["Perfect Chaos's work", chaos7(), workAt(4)],
    ])('SA-33: gives no sample when the read of %s fails', (_, values, blocked) => {
        const memory = fakeSaMemory(fakeSaRam(values));
        expect(readSaRaw(memory)?.boss).not.toBeNull();
        let met = 0;
        const failing: GameMemory = { ...memory, read: (a, n) => (a === BigInt(blocked) ? (met++, null) : memory.read(a, n)) };
        expect(readSaRaw(failing)).toBeNull();
        expect(met).toBeGreaterThan(0);
    });

    it.each([
        ['none', 0],
        ['out of main RAM', 0xbf2061d8],
    ])('SA-33: gives no sample for a boss whose work is %s: its task being made or ended', (_, work) => {
        const values = fight({ tasks: { 1: [{ step: 0x0c9006c0, work }], 6: [GAUGE] } });
        expect(readSaRaw(fakeSaMemory(fakeSaRam(values)))).toBeNull();
    });

    it('SA-33: reads the work where struct task says', () => {
        expect(SA_TASK.work).toBe(32);
    });
});
