import type { GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { describeState, saPack } from './pack.js';

const state = (over: Partial<GameState>): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 1 },
    locationId: 'emerald-coast',
    position: null,
    objectives: {},
    flags: {},
    ...over,
});

describe('describeState', () => {
    it.each([
        [
            'a stage, with everything',
            { variant: 'tails', counters: { act: 2, rings: 42, lives: 5, score: 30 } },
            ['At Emerald Coast, act 2', 'Playing as Tails', '42 rings', '5 lives', 'Score 30'],
        ],
        ['the menus', { locationId: 'menus' }, ['At Menus']],
        ['no character', { counters: { act: 1, rings: 0 } }, ['At Emerald Coast, act 1', '0 rings']],
    ])('tells the AI %s', (_, over, lines) => {
        expect(describeState(state(over))).toEqual(lines);
    });

    it.each([
        ['a place it has no name for', { locationId: 'nowhere' }, /no place nowhere/],
        ['a character it has no name for', { variant: 'shadow' }, /no character shadow/],
    ])('says %s, rather than leave it out', (_, over, why) => {
        expect(() => describeState(state(over))).toThrow(why);
    });
});

describe('saPack', () => {
    /* every HUD value is tracked now (evidence.ts): each shows where the HUD draws it and is
     * hidden where it doesn't (the score off a board run, the clock in a field) */
    it("SA-02: shows the HUD's values together, hiding the ones the HUD doesn't draw", () => {
        const layouts = saPack.catalogue.inventoryLayouts ?? [];
        expect(layouts).toEqual([
            {
                kind: 'counters',
                id: 'hud',
                title: 'Stage',
                counters: ['rings', 'lives', 'time', 'score'],
                hideMissing: true,
            },
        ]);
    });
});
