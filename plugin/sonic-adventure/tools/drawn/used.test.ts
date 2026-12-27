import { describe, expect, it } from 'vitest';
import { fakeObjectLists, fakeSetFile } from '../../fixtures/fake-sets.js';
import { usedSpots } from './used.js';

const [RING, LAMP, LEVER] = [0x8c0869e8, 0x0c907276, 0x0c90ad0c];
const FILES = new Map([
    ['SONICADV/SET0600S.BIN', fakeSetFile([{ kind: 0, pos: [1, 2, 3] }, { kind: 1, pos: [4, 5, 6] }, { kind: 9, pos: [7, 8, 9] }])],
    ['SONICADV/SET0600M.BIN', fakeSetFile([{ kind: 2, pos: [10, 11, 12] }])],
    ['SONICADV/SET0700S.BIN', fakeSetFile([{ kind: 2, pos: [13, 14, 15] }])],
]);
const files = {
    has: (p: string) => FILES.has(p),
    read: (p: string) => {
        const data = FILES.get(p);
        if (!data) throw new Error(`no ${p}`);
        return data;
    },
};
const mem = fakeObjectLists(new Map([['6-0', [RING, LAMP, LEVER]], ['7-0', [RING, LAMP, LEVER]]]));

describe('usedSpots', () => {
    it("SA-37: finds what a player uses in every character's file, not a lamp or a kind past the list", () => {
        expect(usedSpots(mem, 6, 0, files)).toEqual([[1, 2, 3], [10, 11, 12]]);
    });

    it("SA-37: knows a stage's own kinds in that stage alone, and an act no file places has none", () => {
        expect(usedSpots(mem, 7, 0, files)).toEqual([]);
        expect(usedSpots(mem, 6, 1, files)).toEqual([]);
    });
});
