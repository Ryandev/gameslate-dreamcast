import { describe, expect, it } from 'vitest';
import { fakeObjectLists, fakeSetFile } from '../fixtures/fake-sets.js';
import { lastStoryFileOf, objectSteps, readSet, setFileName, setFilesOf } from './sets.js';

describe('setFileName', () => {
    it.each([
        ['an action stage by stage and act', 1, 2, 'S', 'SONICADV/SET0102S.BIN'],
        ['a stage past 9', 12, 0, 'A', 'SONICADV/SET1200A.BIN'],
        ['Station Square, any of its three numbers', 28, 3, 'K', 'SONICADV/SETSS03K.BIN'],
        ["the Egg Carrier's outside", 29, 1, 'E', 'SONICADV/SETEC01E.BIN'],
        ["the Egg Carrier's inside", 32, 5, 'S', 'SONICADV/SETEC35S.BIN'],
        ['Mystic Ruins', 33, 0, 'B', 'SONICADV/SETMR00B.BIN'],
        ['the Past', 34, 2, 'S', 'SONICADV/SETPAST02S.BIN'],
        ['a boss by name', 23, 0, 'A', 'SONICADV/SETZEROA.BIN'],
        ["E-101's second fight", 25, 0, 'E', 'SONICADV/SETE101RE.BIN'],
        ['a garden', 40, 0, 'S', 'SONICADV/SETGARDEN01S.BIN'],
        ['the race', 42, 1, 'S', 'SONICADV/SETAL_RACE01S.BIN'],
    ])('%s', (_, stage, act, suffix, name) => {
        expect(setFileName(stage, act, suffix)).toBe(name);
    });

    it('names none for a named stage past its one area, or a stage the loader reads none for', () => {
        expect(setFileName(23, 1, 'S')).toBeUndefined();
        expect(setFileName(30, 0, 'S')).toBeUndefined();
    });
});

describe('setFilesOf', () => {
    it("gives each character its own file, Sonic's where it has none, and none where Sonic has none", () => {
        const has = (p: string) => p === 'SONICADV/SET0100S.BIN' || p === 'SONICADV/SET0100E.BIN';
        const files = setFilesOf(1, 0, has);
        expect(files[0]).toBe('SONICADV/SET0100S.BIN');
        expect(files[6]).toBe('SONICADV/SET0100E.BIN');
        expect(files[2]).toBe('SONICADV/SET0100S.BIN');
        expect(setFilesOf(1, 1, has).every(f => f === undefined)).toBe(true);
    });
});

describe('lastStoryFileOf', () => {
    it("SA-07: names the act's own L file, and none where it has none (the last story then reads Sonic's)", () => {
        const has = (p: string) => p === 'SONICADV/SETSS04L.BIN' || p === 'SONICADV/SETSS05S.BIN';
        expect(lastStoryFileOf(28, 4, has)).toBe('SONICADV/SETSS04L.BIN');
        expect(lastStoryFileOf(28, 5, has)).toBeUndefined();
        expect(lastStoryFileOf(23, 1, () => true)).toBeUndefined();
    });
});

describe('readSet', () => {
    it("reads each entry's kind (SET_PLAYER dropped), signed turns, position and scale", () => {
        const data = fakeSetFile([
            { kind: 3, ang: [1, -0x4000, 0x7fff], pos: [1.5, -2, 3], scl: [2, 0, 0] },
            { kind: 0x7ffe, pos: [-10, 20, -30], scl: [0.5, 1, 7], player: true },
        ]);
        expect(readSet(data)).toEqual([
            { kind: 3, ang: [1, -0x4000, 0x7fff], pos: [1.5, -2, 3], scl: [2, 0, 0] },
            { kind: 0x7ffe, ang: [0x1111, 0x2222, 0x3333], pos: [-10, 20, -30], scl: [0.5, 1, 7] },
        ]);
    });

    it('refuses a file shorter than its header or its count', () => {
        expect(() => readSet(new Uint8Array(16))).toThrow(/shorter than its header/);
        const cut = fakeSetFile([{ kind: 1, pos: [0, 0, 0] }]).slice(0, 40);
        expect(() => readSet(cut)).toThrow(/says 1 entries/);
    });

    it('refuses a count no act has', () => {
        const data = new Uint8Array(32);
        new DataView(data.buffer).setUint32(0, 5000, true);
        expect(() => readSet(data)).toThrow(/5000 entries/);
    });
});

describe('objectSteps', () => {
    it("reads each kind's step from the act's object list", () => {
        const mem = fakeObjectLists(new Map([['26-3', [0x8c0a6b78, 0x8c05d10c, 0x8c000001]]]));
        expect(objectSteps(mem, 26, 3)).toEqual([0x8c0a6b78, 0x8c05d10c, 0x8c000001]);
    });

    it('refuses a list whose count no list has', () => {
        const mem = fakeObjectLists(new Map([['1-0', Array.from({ length: 1100 }, () => 1)]]));
        expect(() => objectSteps(mem, 1, 0)).toThrow(/1100 kinds/);
    });

    it('refuses a stage or act past object_lists', () => {
        const mem = fakeObjectLists(new Map());
        expect(() => objectSteps(mem, 43, 0)).toThrow(/no stage 43/);
        expect(() => objectSteps(mem, 1, 8)).toThrow(/act 8/);
    });
});
