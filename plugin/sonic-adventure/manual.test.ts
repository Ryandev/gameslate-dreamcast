import { createEvaluationContext, evaluate, referenceFound, spoilerProblems, spoilerView, type GameState, type ReferenceEntry } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { SA_GAME_MODES as M } from './addresses.js';
import { SA_ENEMIES } from './enemies.js';
import { SA_ALL_GROUPS, SA_TRACKED } from './evidence.js';
import { fakeSaMemory, fakeSaRam } from './fixtures/fake-ram.js';
import { SA_STORY } from './manual-text.js';
import { SA_STORY_SECTION_ID } from './manual.js';
import { saPack } from './pack.js';
import { playableFlag, storyClearFlagOf, type SaStoryCharacter } from './progress.js';
import { readSaRaw, saState } from './source.js';

const cat = saPack.catalogue;
const section = (id: string) => {
    const s = cat.reference.find(x => x.id === id);
    if (!s) throw new Error(`no Ref section ${id}`);
    return s;
};
const story = () => section(SA_STORY_SECTION_ID).entries;
const part = (id: string) => {
    const e = story().find(x => x.id === `story_${id}`);
    if (!e) throw new Error(`no story part ${id}`);
    return e;
};
const textOf = (e: ReferenceEntry) => [e.title, e.summary ?? '', e.where ?? '', ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])];
const MANUAL_SECTIONS = ['backstory', SA_STORY_SECTION_ID, 'people', 'how_to_play'];
const manual = () => cat.reference.filter(s => MANUAL_SECTIONS.includes(s.id));
const wordIn = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu');

/* each story's stages in the order it plays them, the test's own copy (progress.ts's
 * storyStages; stage.h's numbers: 1 Emerald Coast, 2 Windy Valley, 3 Twinkle Park, 4 Speed
 * Highway, 5 Red Mountain, 6 Sky Deck, 7 Lost World, 8 Ice Cap, 9 Casinopolis, 10 Final Egg,
 * 12 Hot Shelter, 36 and 37 Sky Chase's acts, 38 Sand Hill) */
const PLAY_ORDER: Readonly<Record<SaStoryCharacter, readonly number[]>> = {
    sonic: [1, 2, 9, 8, 36, 3, 4, 5, 37, 6, 7, 10],
    tails: [2, 9, 8, 36, 38, 37, 6, 4],
    knuckles: [4, 9, 5, 7, 6],
    amy: [3, 12, 10],
    'e-102': [10, 1, 2, 5, 12],
    big: [3, 8, 1, 12],
};
const CHARACTERS = Object.keys(PLAY_ORDER) as SaStoryCharacter[];

/* each part, the story it's in and the stage whose clear opens it (null: once playable) */
const GATES: ReadonlyArray<readonly [string, SaStoryCharacter, number | null]> = [
    ['sonic-start', 'sonic', null],
    ['sonic-tails', 'sonic', 1],
    ['sonic-casino', 'sonic', 9],
    ['sonic-shot-down', 'sonic', 36],
    ['sonic-amy', 'sonic', 4],
    ['sonic-carrier', 'sonic', 37],
    ['sonic-ruins', 'sonic', 7],
    ['tails-start', 'tails', null],
    ['tails-casino', 'tails', 9],
    ['tails-shot-down', 'tails', 36],
    ['tails-carrier', 'tails', 37],
    ['tails-missile', 'tails', 4],
    ['knuckles-start', 'knuckles', null],
    ['knuckles-city', 'knuckles', 9],
    ['knuckles-mountain', 'knuckles', 5],
    ['knuckles-shrine', 'knuckles', 7],
    ['knuckles-carrier', 'knuckles', 6],
    ['amy-start', 'amy', null],
    ['amy-park', 'amy', 3],
    ['amy-ship', 'amy', 12],
    ['amy-search', 'amy', 10],
    ['gamma-start', 'e-102', null],
    ['gamma-frog', 'e-102', 1],
    ['gamma-turn', 'e-102', 2],
    ['gamma-mountain', 'e-102', 5],
    ['gamma-zeta', 'e-102', 12],
    ['big-start', 'big', null],
    ['big-chase', 'big', 8],
    ['big-beach', 'big', 1],
    ['big-ship', 'big', 12],
];

/* the stages each part waits for: its story's, up to its own */
const chainOf = (c: SaStoryCharacter, after: number | null): number[] => {
    if (after === null) return [];
    const order = PLAY_ORDER[c];
    return order.slice(0, order.indexOf(after) + 1);
};

/*
 * A save as the live pack reads it: hand-made RAM with these event flags, in Station Square's
 * field, decoded by readSaRaw and saState. `progress` lists, per character, playable or not and
 * the stages its story has cleared.
 */
type Progress = Partial<Record<SaStoryCharacter, readonly number[]>>;
function stateOf(progress: Progress, groups = SA_TRACKED, gameMode: number = M.FIELD, demoPlaying = 0): GameState {
    const events: Record<number, number> = {};
    for (const [c, stages] of Object.entries(progress) as Array<[SaStoryCharacter, readonly number[]]>) {
        events[playableFlag(c)] = 1;
        for (const stage of stages) events[storyClearFlagOf(c, stage)] = 1;
    }
    const raw = readSaRaw(fakeSaMemory(fakeSaRam({ gameMode, stage: 26, events, demoPlaying })));
    if (!raw) throw new Error('expected a raw read');
    return saState(raw, 0, groups);
}
/* the same, with one flag cleared: a playable flag or a stage's clear */
function knockedOut(progress: Progress, c: SaStoryCharacter, knock: 'playable' | number): GameState {
    const state = stateOf(progress);
    const events = [...(state.flagSets?.['events'] ?? [])];
    events[knock === 'playable' ? playableFlag(c) : storyClearFlagOf(c, knock)] = 0;
    return { ...state, flagSets: { ...state.flagSets, events } };
}

const reveal = (e: ReferenceEntry, s: GameState) => (e.revealWhen ? evaluate(e.revealWhen, s, createEvaluationContext(cat, s)) : 'met');
const views = (e: ReferenceEntry, s: GameState) => {
    const ctx = createEvaluationContext(cat, s);
    return (['found', 'left', 'all'] as const).map(level =>
        spoilerView(level, { found: referenceFound(e, s, ctx), safe: e.revealWhen ? evaluate(e.revealWhen, s, ctx) : undefined, kind: 'title' }),
    );
};
const openParts = (s: GameState) => story().filter(e => reveal(e, s) === 'met').map(e => e.id.replace(/^story_/, ''));

describe("SA-15: Ref reads like the game's manual", () => {
    it('SA-15: lists Backstory, The Story So Far, People and How to Play, in a manual’s order, then the Bosses', () => {
        expect(cat.reference.map(s => s.id)).toEqual([...MANUAL_SECTIONS, 'bosses']);
        expect(cat.reference.map(s => s.title)).toEqual(['Backstory', 'The Story So Far', 'People', 'How to Play', 'Bosses']);
        /* Enemies stays its own section, from the disc's build */
        expect(cat.actorNotes?.reference?.id).toBe('enemies');
    });

    it('SA-15: leaves no TODO and no empty line in any entry', () => {
        const all = manual().flatMap(s => [s.title, s.intro ?? '', ...s.entries.flatMap(textOf)]);
        expect(all.filter(t => /TODO/.test(t))).toEqual([]);
        expect(manual().flatMap(s => s.entries).filter(e => !e.summary)).toEqual([]);
        const drawnLines = manual().flatMap(s => s.entries.flatMap(e => [e.where, ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])]));
        expect(drawnLines.filter(t => t !== undefined && t.trim() === '')).toEqual([]);
    });

    it('SA-15: titles every person "Name, the description", with a Where line and a one-line summary that doesn’t repeat the name', () => {
        for (const e of section('people').entries) {
            expect(e.title, e.id).toMatch(/^[^,]+, (the|Amy’s) [^,]+$/);
            expect(e.where, e.id).toBeTruthy();
            expect(e.summary, e.id).toMatch(/^[^\n]{1,100}$/);
            const name = e.title.split(',')[0] ?? '';
            expect(e.summary, e.id).not.toMatch(wordIn(name));
        }
    });

    it('SA-15: names no source in any text', () =>
        expect(manual().flatMap(s => s.entries.flatMap(textOf)).filter(t => /Prima|Wikipedia|BradyGames|booklet|guide says/i.test(t))).toEqual([]));
});

describe('SA-16: the story so far opens as each story is played', () => {
    it('SA-16: lists every story’s parts, each story in the order it plays', () =>
        expect(story().map(e => e.id)).toEqual(GATES.map(([id]) => `story_${id}`)));

    it('SA-16: gates each part on its character being playable and its story’s stages up to its own, in play order', () => {
        for (const [id, c, after] of GATES) {
            const chain = chainOf(c, after);
            const just = stateOf({ [c]: chain });
            expect(reveal(part(id), just), id).toBe('met');
            expect(reveal(part(id), knockedOut({ [c]: chain }, c, 'playable')), `${id} without ${c} playable`).toBe('unmet');
            for (const stage of chain) expect(reveal(part(id), knockedOut({ [c]: chain }, c, stage)), `${id} without stage ${stage}`).toBe('unmet');
        }
    });

    it('SA-16: opens a part on its own story’s flags alone: every other story done, its own not begun, it stays shut', () => {
        for (const [id, c] of GATES) {
            const others: Progress = Object.fromEntries(CHARACTERS.filter(x => x !== c).map(x => [x, PLAY_ORDER[x]]));
            expect(reveal(part(id), stateOf(others)), id).toBe('unmet');
        }
    });

    it('SA-16: on a new file shows Sonic’s first part at every level, and holds the rest back: "?" at level 2, left out at level 1', () => {
        const fresh = stateOf({ sonic: [] });
        expect(views(part('sonic-start'), fresh)).toEqual(['shown', 'shown', 'shown']);
        for (const e of story().filter(x => x.id !== 'story_sonic-start')) expect(views(e, fresh), e.id).toEqual(['withheld', 'masked', 'shown']);
    });

    it('SA-16: holds every part back in the menus and in a demo, where no save is read', () => {
        const everything: Progress = Object.fromEntries(CHARACTERS.map(c => [c, PLAY_ORDER[c]]));
        for (const mode of [M.MENU_RUN, M.TITLE]) {
            const s = stateOf(everything, SA_TRACKED, mode);
            for (const e of story()) expect(reveal(e, s), `${e.id} in mode ${mode}`).toBe('unknown');
        }
        /* a demo plays a stage, but on no save of the player's */
        const demo = stateOf(everything, SA_TRACKED, M.ACTION, 1);
        for (const e of story()) expect(reveal(e, demo), `${e.id} in a demo`).toBe('unknown');
        expect(reveal(part('sonic-ruins'), stateOf(everything, SA_TRACKED, M.ACTION)), 'the same stage, played').toBe('met');
    });

    it('SA-16: reads the shipped evidence: with the event flags left out every part is unknown, and they ship', () => {
        expect(SA_TRACKED.has('events')).toBe(true);
        const s = stateOf({ sonic: PLAY_ORDER.sonic }, new Set([...SA_ALL_GROUPS].filter(g => g !== 'events')));
        for (const e of story()) expect(reveal(e, s), e.id).toBe('unknown');
    });
});

/*
 * Names a part brings in, each with the first part allowed to name it (the test's own list):
 * no text shown before that part opens may name them.
 */
const NAMED_FROM: ReadonlyArray<readonly [string, string]> = [
    ['Tornado 2', 'sonic-carrier'],
    ['Beta', 'gamma-frog'],
    ['Delta', 'gamma-frog'],
    ['Epsilon', 'gamma-frog'],
    ['Zeta', 'gamma-frog'],
    ['temple', 'sonic-ruins'],
    ['pendant', 'amy-search'],
    ['E-104', 'gamma-mountain'],
    ['E-105', 'gamma-zeta'],
    ['cell', 'amy-ship'],
];
/* the same names, brought in by another story on its own */
const ALSO_NAMED_FROM: ReadonlyArray<readonly [string, string]> = [
    ['Tornado 2', 'tails-carrier'],
    ['temple', 'knuckles-shrine'],
    ['cell', 'gamma-turn'],
];

/* turns no text tells, gated or not: the ancient past and who is in it, the last story and its
 * fight, and how each story ends */
const HELD_BACK =
    /Tikal|Pachacamac|Perfect Chaos|Super Sonic|\bthe past\b|long ago|thousands of years|ancient (echidnas?|tribe|times)|ancestor|flashback|finds (its|her|the bird’s) family|reunit|Beta ?(mk|mark)|rebuilt as|echidna (tribe|clan|people)|guardian of the Chao|vision|self-destruct|bird inside|E-101R|E-101 ?(mk|mark)|Egg Viper|Egg Walker|parents|flood|restor|put back together|whole again|rises again|lifts? (back )?into the sky|last story|seven emeralds at once/i;

describe('SA-19: nothing tells a turn before its part, or a twist at all', () => {
    it('SA-19: the name list is the parts’ own: each name first appears in its part', () => {
        for (const [name, from] of [...NAMED_FROM, ...ALSO_NAMED_FROM]) expect(textOf(part(from)).join(' '), `${name} in ${from}`).toMatch(wordIn(name));
    });

    /* a playthrough of each story alone, a stage at a time, then all six together a stage each in turn */
    function sweep(steps: readonly Progress[]) {
        let shown = new Set<string>();
        for (const [i, s] of steps.map(p => stateOf(p)).entries()) {
            const open = new Set(openParts(s));
            /* a part once open stays open */
            for (const id of shown) expect(open.has(id), `step ${i}: ${id} closed again`).toBe(true);
            shown = open;
            const named = [...NAMED_FROM, ...ALSO_NAMED_FROM];
            const allowed = (name: string) => named.some(([n, from]) => n === name && open.has(from));
            const text = cat.reference.flatMap(sec => sec.entries.filter(e => reveal(e, s) === 'met').flatMap(textOf));
            for (const [name] of named) if (!allowed(name)) expect(text.filter(t => wordIn(name).test(t)), `step ${i}: ${name} named early`).toEqual([]);
        }
    }

    it('SA-19: opens each story’s parts exactly at their stages, one story played alone', () => {
        for (const c of CHARACTERS) {
            const order = PLAY_ORDER[c];
            const steps: Progress[] = [{}, { [c]: [] }, ...order.map((_, k) => ({ [c]: order.slice(0, k + 1) }))];
            sweep(steps);
            for (const [k, p] of steps.entries()) {
                const cleared = p[c];
                const expected = cleared === undefined ? [] : GATES.filter(([, gc, after]) => gc === c && (after === null || cleared.includes(after))).map(([id]) => id);
                expect(openParts(stateOf(p)), `${c} step ${k}`).toEqual(expected);
            }
        }
    });

    it('SA-19: holds with all six stories played side by side, a stage of each in turn', () => {
        const longest = Math.max(...CHARACTERS.map(c => PLAY_ORDER[c].length));
        const steps: Progress[] = [];
        for (let k = 0; k <= longest; k++) steps.push(Object.fromEntries(CHARACTERS.map(c => [c, PLAY_ORDER[c].slice(0, k)])));
        sweep(steps);
        expect(openParts(stateOf(steps[steps.length - 1] ?? {}))).toEqual(GATES.map(([id]) => id));
    });

    /* every string the pack draws, but ids, conditions and pictures; the variants are drawn
     * only while that character is played, so they're read apart below */
    const SKIP = new Set(['id', 'icon', 'flag', 'counter', 'has', 'locationId', 'item', 'needs', 'slots', 'counters', 'location', 'variants', 'set', 'file']);
    const CONDITIONS = new Set(['done', 'revealWhen', 'collectedBy', 'when', 'availableWhen', 'hiddenWhen', 'failed']);
    function strings(v: unknown, out: string[]): string[] {
        if (typeof v === 'string') out.push(v);
        else if (Array.isArray(v)) for (const x of v) strings(x, out);
        else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!SKIP.has(k) && !CONDITIONS.has(k)) strings(x, out);
        return out;
    }
    /* a boss beaten is told by its own entry alone, held back until then (SA-30, bosses.test.ts) */
    const shownEarly = { ...cat, reference: cat.reference.map(s => (s.id === 'bosses' ? { ...s, entries: [] } : s)) };
    const drawn = () => [...strings(shownEarly, []), ...SA_ENEMIES.flatMap(e => [e.name, e.tip])].filter(t => !/^The last story$/.test(t));

    it('SA-19: no section, mission, step, item, chip, enemy or manual text tells a held-back turn', () => expect(drawn().filter(t => HELD_BACK.test(t))).toEqual([]));

    it('SA-19: the check reads the manual, the missions and items, the chips and the enemies, and catches the turns', () => {
        const all = drawn();
        expect(all).toContain('Back in Station Square');
        expect(all).toContain('Emerald Coast, C');
        expect(all).toContain('Next emblem here?');
        expect(all.some(t => t.startsWith('For Sonic, found in'))).toBe(true);
        expect(all.some(t => t.startsWith('Perches out of reach'))).toBe(true);
        for (const turn of [
            'Pachacamac leads the clan',
            'long ago, on this island',
            'thousands of years before',
            'the ancient echidnas',
            'an echidna tribe',
            'her ancestors',
            'a flashback',
            'the bird finds its family',
            'reunited at last',
            'Beta Mk. II',
            'rebuilt as a new robot',
            'the guardian of the Chao',
            'a vision of fire',
            'he chooses to self-destruct',
            'the Egg Viper',
            'the Egg Walker',
            'the emerald is whole again',
            'the island rises again',
            'it lifts back into the sky',
            'the last story begins',
            'all seven emeralds at once',
            'the Master Emerald is put back together',
            'Tikal shows Sonic the past',
            'Chaos becomes Perfect Chaos',
            'Sonic turns into Super Sonic',
            'Gamma frees the bird inside him',
            'Beta comes back as E-101R',
            'the bird finds its parents',
            'Station Square is flooded',
            'the Master Emerald is restored',
        ])
            expect(HELD_BACK.test(turn), turn).toBe(true);
        /* the one gated text the check lets by is the last story's own mission and emblem, held
         * back until all six stories end */
        expect(strings(shownEarly, []).filter(t => HELD_BACK.test(t)).every(t => t === 'The last story')).toBe(true);
    });

    it('SA-19: the only twist in a variant’s label is Tikal’s, drawn only while she is played', () =>
        expect((cat.variants ?? []).map(v => v.label).filter(l => HELD_BACK.test(l))).toEqual(['Tikal']));

    it('SA-19: no always-drawn text names a gated part', () => expect(spoilerProblems(cat)).toEqual([]));
});

describe('SA-17: People names the manual’s cast from the start', () => {
    it('SA-17: lists the six heroes, Dr. Eggman, Chaos, Froggy, ZERO and Amy’s bird, none gated', () => {
        expect(section('people').entries.map(e => e.title.split(',')[0])).toEqual([
            'Sonic',
            'Miles “Tails” Prower',
            'Knuckles',
            'Amy Rose',
            'E-102 Gamma',
            'Big',
            'Dr. Eggman',
            'Chaos',
            'Froggy',
            'ZERO',
            'The bird',
        ]);
        expect(section('people').entries.filter(e => e.revealWhen).map(e => e.id)).toEqual([]);
    });
});

describe('SA-18: How to Play', () => {
    const row = (entry: string, label: string) => {
        const r = section('how_to_play').entries.find(e => e.id === `how_${entry}`)?.rows?.find(x => x.label === label);
        if (!r) throw new Error(`no row ${entry}/${label}`);
        return r.detail;
    };

    it('SA-18: covers the controller, each character, rings, boxes, fields, upgrades, emblems, mini-games, the Chao and saving', () =>
        expect(section('how_to_play').entries.map(e => e.id)).toEqual([
            'how_controls',
            'how_sonic',
            'how_tails',
            'how_knuckles',
            'how_amy',
            'how_gamma',
            'how_big',
            'how_rings',
            'how_boxes',
            'how_fields',
            'how_upgrades',
            'how_emblems',
            'how_mini-games',
            'how_chao',
            'how_saving',
        ]));

    /* the buttons, from the US manual's pages and the decomp's pad.c (jump A; action B or X;
     * grab B, X or Y; back to the title A, B, X, Y and Start) */
    it('SA-18: gives each move the buttons the game reads', () => {
        expect(row('controls', 'A Button')).toMatch(/^Jump\./);
        expect(row('controls', 'B, X or Y Button')).toMatch(/^Pick something up/);
        expect(row('sonic', 'Homing attack')).toMatch(/^A again in the air/);
        expect(row('sonic', 'Spin dash')).toMatch(/^Hold B or X/);
        expect(row('sonic', 'Light speed dash')).toMatch(/Light Speed Shoes: hold B or X/);
        expect(row('tails', 'Fly')).toMatch(/^A in the air/);
        expect(row('tails', 'Tail spin')).toMatch(/^B or X/);
        expect(row('knuckles', 'Glide')).toMatch(/^Hold A after a jump/);
        expect(row('knuckles', 'Punch')).toMatch(/^B or X\./);
        expect(row('knuckles', 'Dig')).toMatch(/B or X together with A/);
        expect(row('amy', 'Hammer')).toMatch(/^B or X/);
        expect(row('gamma', 'Lock on')).toMatch(/^Hold B or X/);
        expect(row('gamma', 'Roll')).toMatch(/A puts him back on his feet/);
        expect(row('gamma', 'Hover')).toMatch(/hold A in the air/);
        expect(row('big', 'Cast')).toMatch(/hold B or X/);
        expect(row('big', 'Reel in fast')).toMatch(/^A\./);
        expect(row('big', 'Reel in slowly')).toBe('B or X.');
        expect(row('big', 'Swim')).toMatch(/Hold A to sink/);
    });

    it('SA-18: says what rings and lives do, what the Chao Garden is and how the game saves', () => {
        const all = (id: string) => textOf(section('how_to_play').entries.find(e => e.id === `how_${id}`) ?? { id, title: '' }).join(' ');
        expect(all('rings')).toMatch(/extra life for each 100/);
        expect(all('rings')).toMatch(/costs you your rings/);
        expect(all('chao')).toMatch(/hatch and raise Chao/);
        expect(all('saving')).toMatch(/memory card/);
        expect(all('saving')).toMatch(/saves on its own/);
    });

    it('SA-18: names Y only where the game takes it, picking things up', () => {
        const rows = section('how_to_play').entries.flatMap(e => (e.rows ?? []).map(r => `${r.label}: ${r.detail}`));
        expect(rows.filter(r => /\bY\b/.test(r))).toEqual([
            'B, X or Y Button: Pick something up in front of you.',
            'B, X or Y Button, carrying on the move: Throw it.',
            'B, X or Y Button, carrying and standing still: Put it down.',
            'B, X or Y Button, held while carrying: Move the pad to shake it.',
            'A, B, X, Y and Start together: Back to the title screen.',
        ]);
    });

    it('SA-18: shows How to Play, People and the Backstory from the start', () =>
        expect(['how_to_play', 'people', 'backstory'].flatMap(id => section(id).entries).filter(e => e.revealWhen).map(e => e.id)).toEqual([]));
});

/* the source's story text matches the catalogue's, part for part */
it('SA-16: every part in manual-text.ts is in the Ref, gated', () =>
    expect(SA_STORY.map(p => [p.id, part(p.id).revealWhen !== undefined])).toEqual(GATES.map(([id]) => [id, true])));
