import fs from 'node:fs';
import { createPackViewContext, evaluate, type GameState } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { describeState, saPack } from './pack.js';
import { SA_STORY_CHARACTERS, stageEmblem, stageStepId, type SaStoryCharacter } from './progress.js';
import { stagePlaceId } from './places.js';
import { SA_ICON_IDS, SA_PICTURE_ICON_IDS } from './icons.js';
import { SA_CHARACTERS } from './source.js';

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
            { variant: 'tails', counters: { act: 2, rings: 42, 'lives-tails': 5, score: 30 } },
            ['At Emerald Coast, act 2', 'Playing as Tails', '42 rings', '5 lives', 'Score 30'],
        ],
        [
            "a boss fight, its bar in halves (SA-22)",
            { locationId: 'hot-shelter', variant: 'e-102', counters: { act: 3, 'boss-health': 3.5, 'boss-health-full': 4 } },
            ['At Hot Shelter, act 3', 'Playing as E-102 Gamma', 'The boss has 3.5 of 4 health left'],
        ],
        ['the menus', { locationId: 'menus' }, ['At Menus']],
        ['no character', { counters: { act: 1, rings: 0 } }, ['At Emerald Coast, act 1', '0 rings']],
        ['a stage number with no place (SA-04)', { locationId: 'stage-99' }, ['At stage 99']],
        [
            'a character number with no character (SA-04)',
            { counters: { character: 8, lives: 3 } },
            ['At Emerald Coast', 'Playing as character #8', '3 lives'],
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

const bits = (...ns: number[]) => {
    const bytes = Array.from({ length: 17 }, () => 0);
    for (const n of ns) bytes[n >> 3] = (bytes[n >> 3] ?? 0) | (1 << (n & 7));
    return bytes;
};

describe('describeState, the emblems here (SA-10)', () => {
    it.each([
        [
            "Knuckles in Casinopolis with its C won: B next, and what it asks",
            { locationId: 'casinopolis', variant: 'knuckles', counters: { emblems: 1 }, flagSets: { emblems: bits(83) } },
            ['1 of 130 emblems', "Knuckles' next emblem in Casinopolis is B: clear it without taking a hint"],
        ],
        [
            'Sonic in Emerald Coast with none: C next',
            { variant: 'sonic', counters: { emblems: 0 }, flagSets: { emblems: bits() } },
            ['0 of 130 emblems', "Sonic's next emblem in Emerald Coast is C: clear the stage"],
        ],
        [
            'Big in Emerald Coast with all three',
            { variant: 'big', counters: { emblems: 3 }, flagSets: { emblems: bits(28, 60, 92) } },
            ['3 of 130 emblems', "Big has all three of Emerald Coast's emblems"],
        ],
        [
            'Tails in Emerald Coast, where he has no emblems',
            { variant: 'tails', counters: { emblems: 0 }, flagSets: { emblems: bits() } },
            ['0 of 130 emblems'],
        ],
        [
            "the Egg Carrier with two of its field emblems taken",
            { locationId: 'egg-carrier', variant: 'amy', counters: { emblems: 2 }, flagSets: { emblems: bits(122, 125) } },
            ['2 of 130 emblems', "2 of Egg Carrier's 4 field emblems left (the Map's Field emblems show where)"],
        ],
        [
            "Station Square with one of its field emblems taken, the bits either side of its four not counted",
            { locationId: 'station-square', variant: 'sonic', counters: { emblems: 3 }, flagSets: { emblems: bits(117, 118, 122) } },
            ['3 of 130 emblems', "3 of Station Square's 4 field emblems left (the Map's Field emblems show where)"],
        ],
        [
            "Mystic Ruins with two of its field emblems taken, the one before its four not counted",
            { locationId: 'mystic-ruins', variant: 'big', counters: { emblems: 3 }, flagSets: { emblems: bits(125, 126, 129) } },
            ['3 of 130 emblems', "2 of Mystic Ruins' 4 field emblems left (the Map's Field emblems show where)"],
        ],
        ['no emblems read', { variant: 'sonic' }, []],
        ['the Past, which places none of its own', { locationId: 'the-past', variant: 'sonic', counters: { emblems: 0 }, flagSets: { emblems: bits() } }, ['0 of 130 emblems']],
    ])('tells the AI %s', (_, over, lines) => {
        const all = describeState(state(over));
        expect(all.filter(l => /emblem/.test(l))).toEqual(lines);
    });
});

describe('describeState, the A step as the build labelled it (SA-13)', () => {
    /* made-up targets, never the game's */
    const labels = {
        /* decoys first: another character's A step on the stage, and Sonic's on another stage */
        'emblem-e-102-1-A': 'A: Clear it with more than 0:09 left.',
        'emblem-sonic-2-A': 'A: Clear it in under 0:27.',
        /* and the same mission's B step, so a read of the wrong grade shows */
        'emblem-sonic-1-B': 'B: Clear it in under 0:05.',
        'emblem-sonic-1-A': 'A: Clear it in under 0:16.',
    };
    const sonic = (...won: number[]) => state({ variant: 'sonic', counters: { emblems: won.length }, flagSets: { emblems: bits(...won) } });

    it('tells the A step as Missions shows it when the next emblem is A', () => {
        const lines = describeState(sonic(64, 32), createPackViewContext(saPack.catalogue, labels));
        expect(lines).toContain("Sonic's next emblem in Emerald Coast is A: clear it in under 0:16");
        expect(lines.filter(l => /0:09|0:27|0:05/.test(l))).toEqual([]);
        /* a B step a build labelled reads as labelled too, when B is next */
        expect(describeState(sonic(64), createPackViewContext(saPack.catalogue, labels))).toContain("Sonic's next emblem in Emerald Coast is B: clear it in under 0:05");
    });

    /* each timed character's A wording through the AI's line, with another timed character's A
     * step on the same stage as the decoy (made-up times) */
    it.each<[SaStoryCharacter, number, string, string]>([
        ['knuckles', 4, 'A: Clear it in 0:41 or less.', "Knuckles' next emblem in Speed Highway is A: clear it in 0:41 or less"],
        ['amy', 12, 'A: Clear it in 0:42 or less.', "Amy's next emblem in Hot Shelter is A: clear it in 0:42 or less"],
        ['e-102', 1, 'A: Clear it with more than 0:43 left.', "E-102 Gamma's next emblem in Emerald Coast is A: clear it with more than 0:43 left"],
    ])('tells %s’s A step as Missions words it', (c, stage, label, line) => {
        const context = createPackViewContext(saPack.catalogue, { [stageStepId(c === 'amy' ? 'e-102' : 'sonic', stage, 'A')]: 'A: Clear it in under 0:44.', [stageStepId(c, stage, 'A')]: label });
        const won = [stageEmblem(c, stage, 'C'), stageEmblem(c, stage, 'B')];
        const lines = describeState(state({ locationId: stagePlaceId(stage), variant: c, counters: { emblems: 2 }, flagSets: { emblems: bits(...won) } }), context);
        expect(lines).toContain(line);
        expect(lines.filter(l => /0:44/.test(l))).toEqual([]);
    });

    it('tells the committed words for C or B, and for A before a build', () => {
        expect(describeState(sonic(64), createPackViewContext(saPack.catalogue, {}))).toContain("Sonic's next emblem in Emerald Coast is B: clear it with 50 rings or more");
        expect(describeState(sonic(64, 32), createPackViewContext(saPack.catalogue, {}))).toContain("Sonic's next emblem in Emerald Coast is A: clear it inside the stage's target time");
        expect(describeState(sonic(64, 32))).toContain("Sonic's next emblem in Emerald Coast is A: clear it inside the stage's target time");
    });

    it('refuses an A step label that doesn’t start with its grade', () => {
        const wrong = createPackViewContext(saPack.catalogue, { 'emblem-sonic-1-A': 'B: Clear it in under 0:16.' });
        expect(() => describeState(sonic(64, 32), wrong)).toThrow('doesn\'t start with "A: "');
    });
});

describe('the chat chips (SA-10)', () => {
    const chips = saPack.catalogue.chips;
    it("offers the next emblem in play, and each character's own chip only to them", () => {
        const next = chips.find(c => c.id === 'next-emblem');
        for (const variant of SA_STORY_CHARACTERS) expect(evaluate(next?.when ?? { flag: 'x' }, state({ variant })), variant).toBe('met');
        /* only a met condition offers a chip (sdk chips.ts): in the menus no character is read */
        expect(evaluate(next?.when ?? { flag: 'x' }, state({ locationId: 'menus' }))).not.toBe('met');
        const knuckles = chips.find(c => c.id === 'needs-knuckles');
        expect(knuckles?.label).toBe('What does Knuckles need here?');
        expect(evaluate(knuckles?.when ?? { flag: 'x' }, state({ variant: 'knuckles' }))).toBe('met');
        expect(evaluate(knuckles?.when ?? { flag: 'x' }, state({ variant: 'sonic' }))).toBe('unmet');
        expect(chips.filter(c => c.id.startsWith('needs-'))).toHaveLength(6);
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
                counters: ['boss-health', 'rings', 'lives', 'lives-sonic', 'lives-eggman', 'lives-tails', 'lives-knuckles', 'lives-tikal', 'lives-amy', 'lives-e-102', 'lives-big', 'time', 'score'],
                hideMissing: true,
            },
        ]);
    });
});

describe('the Inventory', () => {
    it("SA-22: shows Boss health out of the full bar's, an amount and no checklist", () => {
        expect(saPack.catalogue.counters?.find(c => c.id === 'boss-health')).toEqual({ id: 'boss-health', label: 'Boss health', max: 'boss-health-full', amount: true });
    });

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

describe('the pictures', () => {
    it("SA-14: names only icons the icons asset builds: the ring on Rings, each character's face on their lives and in Characters", () => {
        const cat = saPack.catalogue;
        const named = [...cat.counters.map(c => c.icon), ...cat.items.map(i => i.icon)].filter((i): i is string => i !== undefined);
        expect(new Set(named)).toEqual(new Set([...SA_ICON_IDS, ...SA_PICTURE_ICON_IDS]));
        expect(cat.counters.find(c => c.id === 'rings')?.icon).toBe('ring');
        expect(cat.counters.find(c => c.id === 'lives')).toEqual({ id: 'lives', label: 'Lives' });
        for (const c of SA_CHARACTERS) expect(cat.counters.find(k => k.id === `lives-${c}`)).toEqual({ id: `lives-${c}`, label: 'Lives', icon: `head-${c}` });
        for (const c of SA_STORY_CHARACTERS) expect(cat.items.find(i => i.id === `character-${c}`)?.icon).toBe(`head-${c}`);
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
        expect(item(/^\*\*Pictures need the cog's build/)).toMatch(/show words/);
        /* confirmed on screen, 2026-12-22: what's left is the menus' load before it */
        expect(item(/^\*\*The title screen/)).toMatch(/reads as the menus for a moment/);
        expect(item(/^\*\*Sand Hill in the story/)).toMatch(/\(untested\)/);
        expect(item(/^\*\*Cart rides and Big/)).toMatch(/HUD draws none/);
        expect(item(/^\*\*The clock/)).toMatch(/a second off/);
        expect(item(/^\*\*An act without floors shows its top ground only/)).toMatch(/hidden/);
        expect(item(/^\*\*Where paths cross on one floor/)).toMatch(/the higher hides the lower/);
        expect(item(/^\*\*A slope between two floors/)).toMatch(/part way along it/);
        expect(item(/^\*\*Ground an object places/)).toMatch(/can still show a gap/);
        expect(item(/^\*\*The painted map is the land's own ground/)).toMatch(/near-black ground stays dark/);
        expect(item(/^\*\*Tails, Knuckles and Gamma/)).toMatch(/over whatever floor/);
        expect(item(/^\*\*Upgrades taken/)).toMatch(/\(untested\)/);
        expect(item(/^\*\*Not every upgrade has a pin/)).toMatch(/Amy's two/);
        /* confirmed on screen, 2026-12-20: what's left is the percentage the app doesn't show */
        expect(item(/^\*\*Stories and emblems, confirmed on screen/)).toMatch(/percentage isn't shown/);
        expect(item(/^\*\*The Story So Far stops short/)).toMatch(/no part shows/);
        expect(item(/^\*\*Item boxes/)).toMatch(/stay on the map/);
        expect(item(/^\*\*The last story/)).toMatch(/Mystic Ruins hasn't been seen/);
        expect(item(/^\*\*Next's directions/)).toMatch(/\(untested\)/);
        expect(item(/^\*\*Boss health/)).toMatch(/\(untested\)/);
        expect(item(/^\*\*The newer pins/)).toMatch(/\(untested\)/);
        expect(item(/^\*\*Bosses in Ref/)).toMatch(/hasn't been watched/);
        expect(items.filter(i => /\(untested\)/.test(i))).toHaveLength(5);
        expect(items).toHaveLength(22);
    });
});
