import { evaluate, type GameState } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { EMBLEM_TOTAL, emblemEntries, SA_ITEMS, SA_MISSIONS } from './missions.js';
import { emblemBit, fieldEmblemNumber } from './pins.js';

const withSets = (emblems: number[], events: number[]): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'station-square',
    position: null,
    objectives: {},
    flags: {},
    flagSets: { emblems, events },
});
const none = () => Array.from({ length: 17 }, () => 0);
const withBits = (bits: number[]) => {
    const emblems = none();
    for (const n of bits) emblems[n >> 3] = (emblems[n >> 3] ?? 0) | (1 << (n & 7));
    return emblems;
};
const noFlags = () => Array.from({ length: 512 }, () => 0);

describe('SA-08: where an upgrade comes from', () => {
    it('SA-08: Amy wins both of hers at Hedgehog Hammer, and every other is found in a field', () => {
        const sources = SA_ITEMS.filter(i => i.category === 'upgrades').map(i => i.source);
        expect(sources.filter(s => s === 'For Amy, won at Hedgehog Hammer on the Egg Carrier.')).toHaveLength(2);
        const rest = sources.filter(s => !s?.startsWith('For Amy'));
        expect(rest).toHaveLength(sources.length - 2);
        for (const s of rest) expect(s).toMatch(/^For [\w. -]+, found in .+\.$/);
    });
});

describe('emblemEntries', () => {
    it('SA-08: lists every emblem once: each bit from 0 to 129', () => {
        const entries = emblemEntries();
        expect(entries).toHaveLength(EMBLEM_TOTAL);
        const bits = entries.map(e => JSON.stringify(e.collectedBy));
        expect(new Set(bits).size).toBe(EMBLEM_TOTAL);
        const all = [...Array(EMBLEM_TOTAL).keys()].map(n => JSON.stringify({ bit: { set: 'emblems', index: n >> 3, mask: 1 << (n & 7) } }));
        expect(new Set(bits)).toEqual(new Set(all));
        expect(new Set(entries.map(e => e.id)).size).toBe(EMBLEM_TOTAL);
    });

    it("collects Sonic's Emerald Coast C by bit 64", () => {
        const entry = emblemEntries().find(e => e.id === 'emblem-sonic-1-C');
        expect(entry).toMatchObject({ name: 'Emerald Coast, C', locationName: "Sonic's emblems", where: 'As Sonic in Emerald Coast: clear the stage.' });
        const emblems = none();
        expect(evaluate(entry?.collectedBy ?? { flag: 'x' }, withSets(emblems, noFlags()))).toBe('unmet');
        emblems[8] = 1;
        expect(evaluate(entry?.collectedBy ?? { flag: 'x' }, withSets(emblems, noFlags()))).toBe('met');
    });
});

describe('the Fields entries', () => {
    it("SA-08: take each field's emblems by the bits the Map's pins take", () => {
        const fields = emblemEntries().filter(e => e.locationName === 'Fields');
        /* fieldEmblemNumber(stage, scl.x): Station Square 26, the Egg Carrier 29, Mystic Ruins 33 */
        const pinned = [26, 29, 33].flatMap(stage => [0, 1, 2, 3].map(x => JSON.stringify(emblemBit(fieldEmblemNumber(stage, x)))));
        expect(fields.map(e => JSON.stringify(e.collectedBy))).toEqual(pinned);
    });
});

describe('SA_MISSIONS', () => {
    const find = (id: string) => {
        const m = SA_MISSIONS.find(x => x.id === id);
        if (!m) throw new Error(`no ${id}`);
        return m;
    };

    it("SA-08: shows a story once its character is playable, done when the story's clear flag is set", () => {
        const story = find('story-e-102');
        const events = noFlags();
        expect(evaluate(story.availableWhen ?? { flag: 'x' }, withSets(none(), events))).toBe('unmet');
        events[69] = 1;
        expect(evaluate(story.availableWhen ?? { flag: 'x' }, withSets(none(), events))).toBe('met');
        expect(evaluate(story.done, withSets(none(), events))).toBe('unmet');
        events[76] = 1;
        expect(evaluate(story.done, withSets(none(), events))).toBe('met');
        expect(story.steps?.map(s => s.label)).toContain('Hot Shelter');
        /* the bosses (E-101 Beta, 24; E-101R, 25) are left out: their names tell what's ahead */
        expect(story.steps?.map(s => s.id)).not.toContain('e-102-clear-24');
        expect(story.steps).toHaveLength(5);
    });

    it("SA-12: lists Sonic's and Tails' story steps in the order their stories play them", () => {
        /* Ice Cap (8) 4th, before Twinkle Park (3); Sky Chase's acts (36, 37) where the story flies them */
        expect(find('story-sonic').steps?.map(s => s.id)).toEqual(
            [1, 2, 9, 8, 36, 3, 4, 5, 37, 6, 7, 10].map(stage => `sonic-clear-${stage}`),
        );
        /* Speed Highway (4) last, and no Emerald Coast (1) or Red Mountain (5) */
        expect(find('story-tails').steps?.map(s => s.id)).toEqual([2, 9, 8, 36, 38, 37, 6, 4].map(stage => `tails-clear-${stage}`));
    });

    it("SA-12: ticks a reordered step by its own stage's flag", () => {
        const story = find('story-sonic');
        const events = noFlags();
        /* 172: Sonic's Ice Cap (stage 8), 4th in his story */
        events[172] = 1;
        const ticked = (story.steps ?? []).filter(s => evaluate(s.done, withSets(none(), events)) === 'met');
        expect(ticked.map(s => s.id)).toEqual(['sonic-clear-8']);
        expect(story.steps?.findIndex(s => s.id === 'sonic-clear-8')).toBe(3);
    });

    it("SA-12: ticks Tails' Sky Chase Act 1 step by its own flag, where his story flies it", () => {
        const story = find('story-tails');
        const events = noFlags();
        /* 234: Tails' Sky Chase Act 1 (stage 36) */
        events[234] = 1;
        const ticked = (story.steps ?? []).filter(s => evaluate(s.done, withSets(none(), events)) === 'met');
        expect(ticked.map(s => s.id)).toEqual(['tails-clear-36']);
        expect(story.steps?.findIndex(s => s.id === 'tails-clear-36')).toBe(3);
    });

    it("SA-08: ticks only the stage whose flag is set, and leaves the bosses out", () => {
        const story = find('story-e-102');
        const events = noFlags();
        events[69] = 1;
        /* 414: E-102's Hot Shelter (stage 12) */
        events[414] = 1;
        const ticked = (story.steps ?? []).filter(s => evaluate(s.done, withSets(none(), events)) === 'met');
        expect(ticked.map(s => s.id)).toEqual(['e-102-clear-12']);
    });

    it('SA-08: keeps the last story back until all six have ended, done when it ends', () => {
        const last = find('story-last');
        const entry = emblemEntries().find(e => e.id === 'emblem-story-last');
        expect(entry?.revealWhen).toEqual(last.revealWhen);
        const events = noFlags();
        expect(evaluate(last.availableWhen ?? { flag: 'x' }, withSets(none(), events))).toBe('unmet');
        events[71] = 1;
        expect(evaluate(last.availableWhen ?? { flag: 'x' }, withSets(none(), events))).toBe('met');
        expect(evaluate(last.done, withSets(none(), events))).toBe('unmet');
        events[78] = 1;
        expect(evaluate(last.done, withSets(none(), events))).toBe('met');
    });

    it("SA-08: lists a stage's emblems C, B, A, with each grade's goal, done when all three are won", () => {
        const stage = find('emblems-knuckles-9');
        expect(stage).toMatchObject({ title: 'Casinopolis', section: "Knuckles' emblems", group: 'side' });
        expect(stage.steps?.map(s => s.label)).toEqual([
            'C: Clear the stage.',
            'B: Clear it without taking a hint.',
            "A: Clear it inside the stage's target time.",
        ]);
        /* 19, 51 and 83: Knuckles' Casinopolis in grades A, B and C */
        const steps = (bits: number[]) => (stage.steps ?? []).map(s => evaluate(s.done, withSets(withBits(bits), noFlags())));
        expect(steps([83])).toEqual(['met', 'unmet', 'unmet']);
        expect(steps([51])).toEqual(['unmet', 'met', 'unmet']);
        expect(steps([19])).toEqual(['unmet', 'unmet', 'met']);
        for (const two of [[83], [83, 51], [83, 19], [51, 19]]) expect(evaluate(stage.done, withSets(withBits(two), noFlags()))).toBe('unmet');
        const emblems = withBits([19, 51]);
        expect(evaluate(stage.done, withSets(emblems, noFlags()))).toBe('unmet');
        emblems[83 >> 3] = (emblems[83 >> 3] ?? 0) | (1 << (83 & 7));
        expect(evaluate(stage.done, withSets(emblems, noFlags()))).toBe('met');
    });

    it("SA-08: offers a character's stage missions once that character is playable", () => {
        const stage = find('emblems-big-12');
        const events = noFlags();
        events[65] = 1;
        expect(evaluate(stage.availableWhen ?? { flag: 'x' }, withSets(none(), events))).toBe('unmet');
        events[70] = 1;
        expect(evaluate(stage.availableWhen ?? { flag: 'x' }, withSets(none(), events))).toBe('met');
    });

    it("SA-11: lists Sonic's stage missions, and his emblems in the checklist, in the Emblem Results page's order", () => {
        const page = ['Emerald Coast', 'Windy Valley', 'Casinopolis', 'Ice Cap', 'Twinkle Park', 'Speed Highway', 'Red Mountain', 'Sky Deck', 'Lost World', 'Final Egg'];
        expect(SA_MISSIONS.filter(m => m.section === "Sonic's emblems").map(m => m.title)).toEqual(page);
        const checklist = emblemEntries().filter(e => e.locationName === "Sonic's emblems" && e.name.endsWith(', C'));
        expect(checklist.map(e => e.name.replace(/, C$/, ''))).toEqual(page);
    });

    it('gives each character a mission per stage with emblems: 32 in all', () => {
        expect(SA_MISSIONS.filter(m => m.group === 'side')).toHaveLength(32);
        expect(SA_MISSIONS.filter(m => m.group === 'main')).toHaveLength(7);
    });
});
