import fs from 'node:fs';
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
        ['a stage number with no place (SA-04)', { locationId: 'stage-99' }, ['At stage 99']],
        [
            'a character number with no character (SA-04)',
            { counters: { character: 8 } },
            ['At Emerald Coast', 'Playing as character #8'],
        ],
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
        const layouts = (saPack.catalogue.inventoryLayouts ?? []).filter(l => l.id === 'hud');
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

describe('the Inventory', () => {
    it('SA-08: shows the Emblems out of 130, the characters and the upgrades, the checklist behind the count', () => {
        const cat = saPack.catalogue;
        expect(cat.counters.find(c => c.id === 'emblems')).toMatchObject({ label: 'Emblems', max: 130 });
        const layout = (id: string) => (cat.inventoryLayouts ?? []).find(l => l.id === id);
        expect(layout('progress')).toMatchObject({ kind: 'counters', counters: ['emblems'] });
        expect(layout('characters')).toMatchObject({
            kind: 'slotGrid',
            slots: ['character-sonic', 'character-tails', 'character-knuckles', 'character-amy', 'character-e-102', 'character-big'],
        });
        const upgrades = layout('upgrades');
        expect(upgrades?.kind === 'slotGrid' ? upgrades.slots : []).toHaveLength(13);
        const emblems = cat.collectibles.find(s => s.id === 'emblems');
        expect(emblems?.counter).toBe('emblems');
        expect(emblems?.entries).toHaveLength(130);
    });
});

describe('the README', () => {
    it('SA-03: its Caveats, before Limitations and pointing to it, name each gap a player meets', () => {
        const readme = fs.readFileSync(new URL('./README.md', import.meta.url), 'utf8');
        const start = readme.indexOf('\n## Caveats\n');
        const end = readme.indexOf('\n## Limitations\n');
        expect(start).toBeGreaterThan(0);
        expect(end).toBeGreaterThan(start);
        const caveats = readme.slice(start, end);
        expect(caveats).toContain('](#limitations)');
        const items = caveats.split('\n- ').slice(1);
        const item = (topic: RegExp) => {
            const found = items.filter(i => topic.test(i));
            expect(found, String(topic)).toHaveLength(1);
            return found[0] ?? '';
        };
        expect(item(/^\*\*Rings and lives are words/)).toMatch(/no\s+picture/);
        expect(item(/^\*\*The title screen/)).toMatch(/menus/);
        expect(item(/^\*\*Sand Hill in the story/)).toMatch(/\(untested\)/);
        expect(item(/^\*\*Cart rides and Big/)).toMatch(/HUD draws none/);
        expect(item(/^\*\*The clock/)).toMatch(/a second off/);
        expect(item(/^\*\*The map shows the top floor only/)).toMatch(/hidden/);
        expect(item(/^\*\*Tails, Knuckles and Gamma/)).toMatch(/over whatever floor/);
        expect(item(/^\*\*Upgrades taken/)).toMatch(/\(untested\)/);
        expect(item(/^\*\*Not every upgrade has a pin/)).toMatch(/Amy's two/);
        expect(item(/^\*\*Stories and the other characters' emblems/)).toMatch(/\(untested\)/);
        expect(item(/^\*\*Item boxes/)).toMatch(/stay on the map/);
        expect(items.filter(i => /\(untested\)/.test(i))).toHaveLength(3);
        expect(item(/^\*\*The last story/)).toMatch(/Sonic's pins/);
        expect(items).toHaveLength(12);
    });
});
