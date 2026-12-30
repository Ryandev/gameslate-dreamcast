import { ActorNotesFileSchema } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { fakeObjectLists, fakeSetFile, type FakeEntry } from '../fixtures/fake-sets.js';
import { SA_ENEMIES } from '../enemies.js';
import { enemyNotes, enemyStages, placeLines } from './bestiary.js';
import type { SetFiles } from './pins.js';

const RHINOTANK = 0x8c0f3eaa;
const COP_SPEEDER = 0x0c90c160;
const OTHER = 0x8c000123;
const enemy = (name: string) => {
    const found = SA_ENEMIES.find(e => e.name === name);
    if (!found) throw new Error(`no ${name}`);
    return found;
};

function filesOf(byName: Record<string, readonly FakeEntry[]>): SetFiles {
    return {
        has: p => p in byName,
        read: p => {
            const entries = byName[p];
            if (!entries) throw new Error(`no ${p}`);
            return fakeSetFile(entries);
        },
    };
}

describe('enemyStages', () => {
    /* each stage's own lists: Speed Highway's act 0 kind 0 is Cop Speeder only in its own module's
     * memory, so a stage read through another stage's memory finds nothing there */
    const emeraldCoast = fakeObjectLists(
        new Map([
            ['1-0', [RHINOTANK, OTHER]],
            ['1-1', [OTHER, RHINOTANK, COP_SPEEDER]],
            ['4-0', [OTHER]],
        ]),
    );
    const speedHighway = fakeObjectLists(new Map([['4-0', [COP_SPEEDER, RHINOTANK]]]));
    /* Emerald Coast's act 0 (Sonic's file places only OTHER), act 1 (Big's file only, the one
     * placing Rhinotank), Speed Highway's act 0 */
    const files = filesOf({
        'SONICADV/SET0100S.BIN': [{ kind: 1, pos: [0, 0, 0] }],
        'SONICADV/SET0101B.BIN': [{ kind: 1, pos: [0, 0, 0] }, { kind: 2, pos: [0, 0, 0] }, { kind: 9, pos: [0, 0, 0] }],
        'SONICADV/SET0400S.BIN': [{ kind: 0, pos: [0, 0, 0] }],
    });
    /* Speed Highway's act 1 has no set file and no list: skipped, not read */
    const met = enemyStages(stage => (stage === 4 ? speedHighway : emeraldCoast), files, new Map([[1, 2], [4, 2]]));

    it("finds each enemy any character's set file places, by the act's own list in its stage's memory", () => {
        expect(met.get(enemy('Rhinotank'))).toEqual([1]);
        expect(met.get(enemy('Cop Speeder'))).toEqual([4]);
    });

    it("SA-07: finds an enemy only the last story's own set file places", () => {
        const fields = fakeObjectLists(new Map([['26-0', [OTHER, RHINOTANK]]]));
        const lastOnly = filesOf({
            'SONICADV/SETSS00S.BIN': [{ kind: 0, pos: [0, 0, 0] }],
            'SONICADV/SETSS00L.BIN': [{ kind: 1, pos: [0, 0, 0] }],
        });
        expect(enemyStages(() => fields, lastOnly, new Map([[26, 1]])).get(enemy('Rhinotank'))).toEqual([26]);
    });

    it("skips a module step in another stage's list", () => {
        /* act 1-1 places kind 2 (Speed Highway's step, in Emerald Coast); kind 9 is past its list */
        expect([...met.keys()].map(e => e.name).sort()).toEqual(['Cop Speeder', 'Rhinotank']);
    });
});

describe('placeLines', () => {
    it('joins place names into lines of at most 400 characters, none split', () => {
        const names = Array.from({ length: 30 }, (_, i) => `Place number ${i} with a long name`);
        const lines = placeLines(names);
        expect(lines.every(l => l.length <= 400)).toBe(true);
        expect(lines.join(', ')).toBe(names.join(', '));
        expect(lines.length).toBeGreaterThan(1);
    });

    it('keeps a line of exactly 400 characters whole', () => {
        const names = ['A'.repeat(199), 'B'.repeat(199)];
        expect(placeLines(names)).toEqual([`${names[0]}, ${names[1]}`]);
        expect(placeLines([...names, 'C'])).toEqual([`${names[0]}, ${names[1]}`, 'C']);
    });
});

describe('enemyNotes', () => {
    it("SA-09: lists the enemies met, in the table order, each with where it is met as the card's Where and its tip as its Tip", () => {
        const notes = enemyNotes(
            new Map([
                [enemy('Cop Speeder'), [4]],
                [enemy('Kiki'), [1, 3, 5]],
            ]),
        );
        expect(Object.keys(notes.actors)).toEqual(['kiki', 'cop_speeder']);
        /* the core loads it through this schema */
        expect(() => ActorNotesFileSchema.parse(notes)).not.toThrow();
        /* where and tip, never stats rows: the card draws Where first and Tip last (QUEST-13) */
        expect(notes.actors['kiki']).toEqual({
            name: 'Kiki',
            where: ['Emerald Coast, Twinkle Park, Red Mountain'],
            tip: enemy('Kiki').tip,
            /* SA-29 */
            picture: 'kiki',
            /* SA-34 */
            filters: { stage: ['emerald-coast', 'twinkle-park', 'red-mountain'] },
        });
    });

    it('fits every enemy, met everywhere, in the schema the core loads it by', () => {
        const all = enemyNotes(new Map(SA_ENEMIES.map(e => [e, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12]])));
        expect(Object.keys(ActorNotesFileSchema.parse(all).actors)).toHaveLength(SA_ENEMIES.length);
    });

    it('fits every place an enemy could be met in within the Where lines the core takes', () => {
        const everywhere = [...Array(43).keys()].filter(s => s !== 0);
        const where = enemyNotes(new Map([[enemy('Kiki'), everywhere]])).actors['kiki']?.where ?? [];
        expect(where.length).toBeGreaterThan(0);
        expect(where.length).toBeLessThanOrEqual(8);
        expect(() => ActorNotesFileSchema.parse(enemyNotes(new Map([[enemy('Kiki'), everywhere]])))).not.toThrow();
    });

    it('names one place once, though several of its stages place the enemy', () => {
        const notes = enemyNotes(new Map([[enemy('Kiki'), [26, 27]]]));
        expect(notes.actors['kiki']?.where).toEqual(['Station Square']);
        /* SA-34: a field has no chip */
        expect(notes.actors['kiki']).not.toHaveProperty('filters');
    });
});
