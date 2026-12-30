import { evaluate, type GameState } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { areaOf, emblemBit, eventFlag, fieldEmblemNumber, itemBoxKind, kindOf, lureFlag } from './pins.js';

const withSets = (flagSets: Record<string, number[]>): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'station-square',
    position: null,
    objectives: {},
    flags: {},
    flagSets,
});

describe('fieldEmblemNumber', () => {
    it.each([
        ['Station Square, its first pickup', 26, 0, 118],
        ['Station Square by its third number, scl.x 3', 28, 3, 121],
        ["the Egg Carrier's outside, scl.x 1.5 (whole part)", 30, 1.5, 123],
        ['Mystic Ruins, scl.x 2', 33, 2, 128],
        ["the Past, which takes Mystic Ruins'", 34, 0, 126],
        ["the Egg Carrier's inside, not among emblem_step's cases: the default", 32, 1, 119],
        ['an action stage: the default', 1, 0, 118],
        ['scl.x past 3 stays at the fourth', 26, 9, 121],
        ['scl.x below 1 is the first', 33, 0.9, 126],
    ])('%s', (_, stage, sclX, n) => {
        expect(fieldEmblemNumber(stage, sclX)).toBe(n);
    });
});

describe('emblemBit', () => {
    it("reads emblem n as bit n % 8 of the save's byte n / 8", () => {
        const cond = emblemBit(121);
        const bytes = Array.from({ length: 17 }, () => 0);
        expect(evaluate(cond, withSets({ emblems: bytes }))).toBe('unmet');
        bytes[15] = 1 << 1;
        expect(evaluate(cond, withSets({ emblems: bytes }))).toBe('met');
        bytes[15] = 0xff & ~(1 << 1);
        expect(evaluate(cond, withSets({ emblems: bytes }))).toBe('unmet');
    });
});

describe('eventFlag', () => {
    it("is met when the flag's byte isn't 0, as event_flag_check tests it", () => {
        const bytes = Array.from({ length: 512 }, () => 0);
        const cond = eventFlag(142);
        expect(evaluate(cond, withSets({ events: bytes }))).toBe('unmet');
        bytes[142] = 2;
        expect(evaluate(cond, withSets({ events: bytes }))).toBe('met');
        bytes[142] = 0;
        bytes[143] = 1;
        expect(evaluate(cond, withSets({ events: bytes }))).toBe('unmet');
    });

    it('is unknown while the state carries no event flags', () => {
        expect(evaluate(eventFlag(142), withSets({}))).toBe('unknown');
    });
});

describe('kindOf', () => {
    it.each([
        ['a kind in range, truncated', 2.7, 2],
        ['below 0: the last kind', -1, 8],
        ['past the end: the first', 9, 0],
    ])('%s', (_, sclX, kind) => {
        expect(kindOf(sclX, 9)).toBe(kind);
    });
});

describe('itemBoxKind', () => {
    it("names a box's item by item_box.h's enum", () => {
        expect(itemBoxKind(3)).toBe('10 rings');
        expect(itemBoxKind(6)).toBe('Extra life');
        expect(itemBoxKind(-2)).toBe('Magnetic shield');
    });
});

describe('lureFlag', () => {
    it.each([
        ['Station Square, any of its numbers', 27, 480],
        ["the Egg Carrier's inside", 32, 478],
        ['Ice Cap', 8, 479],
        ['Mystic Ruins', 33, 481],
        ['elsewhere none', 34, undefined],
    ])('%s', (_, stage, flag) => {
        expect(lureFlag(stage)).toBe(flag);
    });
});

describe('areaOf', () => {
    it.each([
        [26, 'station-square'],
        [28, 'station-square'],
        [29, 'egg-carrier'],
        [32, 'egg-carrier'],
        [33, 'mystic-ruins'],
        [34, 'mystic-ruins'],
        [8, 'other'],
        [35, 'other'],
    ])('stage %i is %s', (stage, area) => {
        expect(areaOf(stage)).toBe(area);
    });
});
