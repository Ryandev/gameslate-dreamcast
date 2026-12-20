import { describe, expect, it } from 'vitest';
import { fakeObjectLists, fakeSetFile, type FakeEntry } from '../fixtures/fake-sets.js';
import { saPack } from '../pack.js';
import { SA_STEPS } from './sets.js';
import { actPins, type SetFiles } from './pins.js';

/* kind numbers in the fake act's list */
const EMBLEM = 0;
const BOX = 1;
const AIR_BOX = 2;
const LEVEL_ITEM = 3;
const RING = 4;
const STEPS = [SA_STEPS.emblem, SA_STEPS.itemBox, SA_STEPS.itemBoxAir, SA_STEPS.levelItem, 0x8c000123];

function filesOf(byName: Record<string, readonly FakeEntry[]>): SetFiles & { reads: string[] } {
    const reads: string[] = [];
    return {
        reads,
        has: p => p in byName,
        read: p => {
            reads.push(p);
            const entries = byName[p];
            if (!entries) throw new Error(`no ${p}`);
            return fakeSetFile(entries);
        },
    };
}

const pinsOf = (stage: number, act: number, byName: Record<string, readonly FakeEntry[]>) =>
    actPins(fakeObjectLists(new Map([[`${stage}-${act}`, STEPS]])), stage, act, filesOf(byName));

describe('actPins', () => {
    it('pins a field emblem by its save bit, and a box with what it holds; not a kind the map skips', () => {
        const pins = pinsOf(33, 1, {
            'SONICADV/SETMR01S.BIN': [
                { kind: EMBLEM, pos: [10, 20, 30], scl: [2, 0, 0] },
                { kind: BOX, pos: [1, 2, 3], scl: [6, 0, 0] },
                { kind: AIR_BOX, pos: [4, 5, 6], scl: [0, 0, 0] },
                { kind: RING, pos: [7, 8, 9] },
            ],
        });
        expect(pins).toEqual([
            { id: 'emblems_33-1_0', world: [10, 20, 30], label: 'Emblem', category: 'emblems', collectedBy: { bit: { set: 'emblems', index: 16, mask: 1 } } },
            { id: 'item-boxes_33-1_0', world: [1, 2, 3], label: 'Extra life', category: 'item-boxes', context: 'In an item box.' },
            { id: 'item-boxes_33-1_1', world: [4, 5, 6], label: 'Speed up', category: 'item-boxes', context: 'In a floating item box.' },
        ]);
    });

    it("shows an upgrade only to its character, collected by its event flag", () => {
        const pins = pinsOf(26, 4, {
            'SONICADV/SETSS04S.BIN': [{ kind: LEVEL_ITEM, pos: [1, 1, 1], scl: [0, 0, 0] }],
        });
        expect(pins).toEqual([
            {
                id: 'upgrades_26-4_0',
                world: [1, 1, 1],
                label: 'Crystal Ring',
                category: 'upgrades',
                collectedBy: { not: { byte: { set: 'events', index: 142, eq: 0 } } },
                hiddenWhen: { not: { variant: 'sonic' } },
            },
        ]);
    });

    it("names the upgrade the stand shows where the placed one isn't found in that field, ended by the placed one's flag", () => {
        /* the Ancient Light (kind 2, Mystic Ruins') placed in Station Square: Sonic's first there is the Crystal Ring */
        const [pin] = pinsOf(26, 4, { 'SONICADV/SETSS04S.BIN': [{ kind: LEVEL_ITEM, pos: [0, 0, 0], scl: [2, 0, 0] }] });
        expect(pin).toMatchObject({ label: 'Crystal Ring', collectedBy: { not: { byte: { set: 'events', index: 159, eq: 0 } } }, hiddenWhen: { not: { variant: 'sonic' } } });
    });

    it('pins no upgrade where its character has none to show', () => {
        expect(pinsOf(1, 0, { 'SONICADV/SET0100S.BIN': [{ kind: LEVEL_ITEM, pos: [0, 0, 0], scl: [0, 0, 0] }] })).toEqual([]);
    });

    it('keeps two emblems at one spot apart', () => {
        const pins = pinsOf(26, 0, {
            'SONICADV/SETSS00S.BIN': [{ kind: EMBLEM, pos: [1, 1, 1], scl: [0, 0, 0] }],
            'SONICADV/SETSS00M.BIN': [{ kind: EMBLEM, pos: [1, 1, 1], scl: [1, 0, 0] }],
        });
        expect(pins.map(p => p.collectedBy)).toHaveLength(2);
    });

    it("drops an upgrade only other characters' files place: the game never shows it", () => {
        const pins = pinsOf(26, 4, {
            'SONICADV/SETSS04S.BIN': [],
            'SONICADV/SETSS04M.BIN': [{ kind: LEVEL_ITEM, pos: [1, 1, 1], scl: [0, 0, 0] }],
        });
        expect(pins).toEqual([]);
    });

    it("collects a lure by its field's flag, and shows it only to Big", () => {
        const [lure] = pinsOf(33, 2, { 'SONICADV/SETMR02S.BIN': [{ kind: LEVEL_ITEM, pos: [0, 0, 0], scl: [13, 0, 0] }] });
        expect(lure).toMatchObject({ label: 'Lure', collectedBy: { not: { byte: { set: 'events', index: 481, eq: 0 } } }, hiddenWhen: { not: { variant: 'big' } } });
    });

    it('merges a spot placed in several files into one pin, hidden from the characters whose files lack it', () => {
        const emblem: FakeEntry = { kind: EMBLEM, pos: [5, 5, 5], scl: [0, 0, 0] };
        const only: FakeEntry = { kind: BOX, pos: [9, 9, 9], scl: [3, 0, 0] };
        const pins = pinsOf(26, 0, {
            'SONICADV/SETSS00S.BIN': [emblem],
            'SONICADV/SETSS00M.BIN': [emblem, only],
        });
        /* every character plays the act: Tails with his own file, the rest with Sonic's */
        expect(pins.map(p => [p.id, p.hiddenWhen])).toEqual([
            ['emblems_26-0_0', undefined],
            ['item-boxes_26-0_0', { not: { variant: 'tails' } }],
        ]);
    });

    it("hides a spot only Sonic's file places from Tails, his own file lacking it, and shows it to the rest", () => {
        const pins = pinsOf(26, 0, {
            'SONICADV/SETSS00S.BIN': [{ kind: BOX, pos: [9, 9, 9], scl: [3, 0, 0] }],
            'SONICADV/SETSS00M.BIN': [],
        });
        expect(pins.map(p => p.hiddenWhen)).toEqual([
            { not: { any: ['sonic', 'eggman', 'knuckles', 'tikal', 'amy', 'e-102', 'big'].map(variant => ({ variant })) } },
        ]);
    });

    it('merges one spot whose positions differ under a tenth', () => {
        const pins = pinsOf(26, 0, {
            'SONICADV/SETSS00S.BIN': [{ kind: EMBLEM, pos: [5, 5, 5] }],
            'SONICADV/SETSS00M.BIN': [{ kind: EMBLEM, pos: [5.04, 5, 4.98] }],
        });
        expect(pins).toHaveLength(1);
        expect(pins[0]?.hiddenWhen).toBeUndefined();
    });

    it('pins no lure where the game sets no flag for it: it would stay once taken', () => {
        expect(pinsOf(1, 0, { 'SONICADV/SET0100S.BIN': [{ kind: LEVEL_ITEM, pos: [0, 0, 0], scl: [13, 0, 0] }] })).toEqual([]);
    });

    it("reads a file every character shares once", () => {
        const files = filesOf({ 'SONICADV/SETSS00S.BIN': [{ kind: EMBLEM, pos: [0, 0, 0] }] });
        actPins(fakeObjectLists(new Map([['26-0', STEPS]])), 26, 0, files);
        expect(files.reads).toEqual(['SONICADV/SETSS00S.BIN']);
    });

    it('pins nothing for a kind past the list, as the practice stage places', () => {
        expect(pinsOf(0, 0, { 'SONICADV/SET0000S.BIN': [{ kind: 18, pos: [0, 0, 0] }] })).toEqual([]);
    });

    it('reads no object list for an act with no set file', () => {
        expect(actPins(fakeObjectLists(new Map()), 26, 5, filesOf({}))).toEqual([]);
    });
});

describe('the categories and sets the pins name', () => {
    it("are the pack's own", () => {
        const pins = pinsOf(33, 2, {
            'SONICADV/SETMR02S.BIN': [
                { kind: EMBLEM, pos: [0, 0, 0] },
                { kind: LEVEL_ITEM, pos: [1, 0, 0], scl: [0, 0, 0] },
                { kind: BOX, pos: [2, 0, 0] },
            ],
        });
        const categories = new Set((saPack.catalogue.pinCategories ?? []).map(c => c.id));
        /* SA-07: item boxes off at first, the rest on */
        expect(Object.fromEntries((saPack.catalogue.pinCategories ?? []).map(c => [c.id, c.shownByDefault]))).toEqual({
            emblems: true,
            upgrades: true,
            'item-boxes': false,
        });
        expect(new Set(pins.map(p => p.category))).toEqual(categories);
        const sets = new Set(saPack.catalogue.flagSets);
        for (const p of pins) for (const m of JSON.stringify(p.collectedBy ?? {}).matchAll(/"set":"([^"]+)"/g)) expect(sets.has(m[1] ?? '')).toBe(true);
    });
});
