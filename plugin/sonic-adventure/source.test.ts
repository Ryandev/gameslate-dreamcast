import { describe, expect, it } from 'vitest';
import { SA_SYMBOLS as S } from './addresses.js';
import { SA_ALL_GROUPS } from './evidence.js';
import { fakeSaMemory, fakeSaRam, type FakeSaRam } from './fixtures/fake-ram.js';
import { readSaRaw, saPhase, saSource, saState, saTimeMs } from './source.js';

const raw = (values: FakeSaRam) => {
    const read = readSaRaw(fakeSaMemory(fakeSaRam(values)));
    if (!read) throw new Error('no read');
    return read;
};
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
    ])('SA-01: reads %s', (_, values, phase) => {
        expect(saPhase(raw(values))).toBe(phase);
    });

    it('SA-01: says a game mode the game has no such value for, rather than guess', () => {
        expect(() => saPhase(raw({ gameMode: 6 }))).toThrow(/game_mode 6 is no mode/);
    });

    it('says a demo flag that is no Bool', () => {
        expect(() => raw({ demoPlaying: 2 })).toThrow(/demo_playing 2 isn't a Bool/);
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
        expect(state.counters).toEqual({ act: 2, rings: 42, lives: 5, time: 62_500 });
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
        ['an attract demo', { gameMode: 4, demoPlaying: 1 }],
        ['the opening movie', { gameMode: 8 }],
    ])("SA-02: puts %s in the menus, with nothing of a stage's", (_, values) => {
        const state = stateOf(values);
        expect(state.locationId).toBe('menus');
        expect(state.counters).toBeUndefined();
        expect(state.variant).toBeUndefined();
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
        ['a game over', { lives: -1 }, { lives: -1 }],
        ['the eighth act', { act: 7 }, { act: 8 }],
        ['the HUD clock at its last minute', { minutes: 99 }, { time: 5_940_000 }],
    ])('reads %s, the edge of its range', (_, values, counters) => {
        expect(stateOf(values).counters).toMatchObject(counters);
    });

    /* the maintainer, 2026-12-17: "if they have stats above 999 show it" */
    it.each([
        ['negative rings', { rings: -1 }, { rings: -1 }],
        ['lives below a game over', { lives: -2 }, { lives: -2 }],
        ['lives at the Sint8 floor', { lives: -128 }, { lives: -128 }],
        /* lives are a Sint8 (addresses.ts): a hack's byte 0xC8 is the game's -56, not 200 */
        ['lives at the byte 0xC8', { lives: 0xc8 }, { lives: -56 }],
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
        expect(state.counters).toEqual({ rings: 7, lives: 4 });
    });

    it('SA-04: shows a character that is none by its number, keeping the rest of the state', () => {
        const state = stateOf({ stage: 1, character: 8, rings: 7, lives: 3 });
        expect(state).not.toBeNull();
        expect(state.locationId).toBe('emerald-coast');
        expect(state).not.toHaveProperty('variant');
        expect(state.counters).toMatchObject({ character: 8, rings: 7, lives: 3 });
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

    it('reads nothing while RAM can’t be read', () => {
        expect(pollWith(null)).toBeNull();
    });

    it.each([
        ['the game mode', S.game_mode],
        ['the demo flag', S.demo_playing],
        ['the stage', S.stage_current],
        ['the character', S.character_current],
        ['the Trial menu pick', S.menu_trial],
        ['the HUD', S.hud],
    ])('reads nothing while %s can’t be read, rather than half a state', (_, address) => {
        expect(pollWith(BigInt(address))).toBeNull();
    });
});
