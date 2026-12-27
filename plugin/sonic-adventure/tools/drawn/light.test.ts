import { describe, expect, it } from 'vitest';
import { FakeRam } from '../../../dreamcast/fixtures/fake-ninja.js';
import { memoryOf } from '../../../dreamcast/memory.js';
import { SA_LAND_ACTS } from '../../rooms.js';
import { actLight, LIGHT_STEPS, lightStep } from './light.js';

/* made-up light files: each palette's entries one colour, by its number */
const PALETTE = LIGHT_STEPS * 8;
const palettes = (...colours: ReadonlyArray<readonly [base: readonly number[], added: readonly number[]]>): Uint8Array => {
    const file = new Uint8Array(colours.length * PALETTE);
    /* blue, green, red, alpha */
    colours.forEach(([[r = 0, g = 0, b = 0], [ar = 0, ag = 0, ab = 0]], p) => {
        for (let i = 0; i < LIGHT_STEPS; i++) file.set([b, g, r, 255, ab, ag, ar, 255], p * PALETTE + i * 8);
    });
    return file;
};
const turns = (y: number, z: number): Uint8Array => {
    const file = new Uint8Array(0x600);
    const view = new DataView(file.buffer);
    view.setInt32(0x5a0, y, true);
    view.setInt32(0x5a4, z, true);
    return file;
};
const discOf = (named: Readonly<Record<string, Uint8Array>>) => {
    const asked: string[] = [];
    const has = (p: string) => (asked.push(p), p in named);
    return { asked, has, read: (p: string) => named[p] ?? new Uint8Array() };
};
const NO_MEMORY = memoryOf([]);
const TWO = palettes([[200, 100, 90], [1, 2, 3]], [[9, 9, 9], [40, 50, 60]]);

describe('actLight', () => {
    it("SA-38: takes the act's own palette: the first one's colours, and the second's added where a model shines", () => {
        const light = actLight(NO_MEMORY, discOf({ 'SONICADV/PL_C1B.BIN': TWO }), 12, 1);
        expect([...light.colours.subarray(0, 6)]).toEqual([200, 100, 90, 1, 2, 3]);
        expect([...light.shiny.subarray(0, 6)]).toEqual([200, 100, 90, 40, 50, 60]);
    });

    it("SA-38: takes the stage's first act's where the act has none, and plain white where neither has", () => {
        const first = discOf({ 'SONICADV/PL_C0B.BIN': TWO });
        expect(actLight(NO_MEMORY, first, 12, 2).colours[0]).toBe(200);
        expect([...actLight(NO_MEMORY, discOf({}), 12, 2).colours.subarray(0, 6)]).toEqual([255, 255, 255, 0, 0, 0]);
    });

    it.each([
        ["the training room's", 0, 0, 'PL_W2B'],
        ["Egg Walker's", 21, 0, 'PL_Q3B'],
        ["Station Square's, by day", 26, 1, 'PL_Q4B'],
        ["a deck's", 29, 2, 'PL_T0B'],
        ["the Egg Carrier's bridge", 29, 3, 'PL_T3B'],
        ["a stage's past Z", 38, 0, 'PL1C0B'],
        ["a digit's", 1, 2, 'PL_12B'],
    ])('SA-38: reads %s light from the file the game does', (_, stage, act, name) => {
        const disc = discOf({});
        actLight(NO_MEMORY, disc, stage, act);
        expect(disc.asked[0]).toBe(`SONICADV/${name}.BIN`);
    });

    it("SA-38: a place in one pure light keeps some of its ground's own colours", () => {
        const [r = 0, g = 0, b = 0] = actLight(NO_MEMORY, discOf({ 'SONICADV/PL_Y2B.BIN': palettes([[200, 0, 0], []], [[], []]) }), 34, 2).colours;
        expect(r).toBe(200);
        expect(Math.min(g, b)).toBeGreaterThan(50);
        expect(Math.max(g, b)).toBeLessThan(r);
    });

    it('refuses a light file cut short', () => {
        expect(() => actLight(NO_MEMORY, discOf({ 'SONICADV/PL_C1B.BIN': TWO.subarray(0, PALETTE) }), 12, 1)).toThrow(/holds no palette 1/);
    });

    it("SA-38: ground facing the light is its first entry, turned as the act's file says", () => {
        const down = actLight(NO_MEMORY, discOf({}), 12, 0);
        const up = { x: 0, y: 1, z: 0 };
        expect(lightStep(up, down)).toBe(0);
        expect(lightStep({ x: 0, y: -1, z: 0 }, down)).toBe(LIGHT_STEPS - 1);
        /* turned a quarter about z it goes level: flat ground is half way, and one side faces it */
        const level = actLight(NO_MEMORY, discOf({ 'SONICADV/SL_C0B.BIN': turns(0, 0x4000) }), 12, 0);
        expect(lightStep(up, level)).toBeCloseTo((LIGHT_STEPS - 1) / 2);
        expect(Math.min(lightStep({ x: 1, y: 0, z: 0 }, level), lightStep({ x: -1, y: 0, z: 0 }, level))).toBeCloseTo(0);
    });

    it("SA-38: Mystic Ruins' light turns by its code's own table, not a file", () => {
        const ram = new FakeRam(0x8ca9a098);
        const table = ram.alloc(72);
        ram.s32(table + 24 + 4, 0x4000);
        const mem = memoryOf([{ name: 'ADV02', origin: 0x8ca9a098, data: ram.data }]);
        expect(lightStep({ x: 0, y: 1, z: 0 }, actLight(mem, discOf({}), 33, 0))).toBe(0);
        expect(lightStep({ x: 0, y: 1, z: 0 }, actLight(mem, discOf({}), 33, 1))).toBeCloseTo((LIGHT_STEPS - 1) / 2);
    });

    it('names a file for every act with land', () => {
        for (const [stage, acts] of SA_LAND_ACTS)
            for (let act = 0; act < acts; act++) {
                if (stage === 33) continue;
                const disc = discOf({});
                actLight(NO_MEMORY, disc, stage, act);
                expect(disc.asked[0]).toMatch(/^SONICADV\/PL[_1][0-9A-Z][0-5]B\.BIN$/);
            }
    });
});
