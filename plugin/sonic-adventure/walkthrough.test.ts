import { createEvaluationContext, evaluate, findNextStep, guardNotNull, type GameState, type WalkthroughStep } from '@gameslate/sdk';
import { playAsNext } from '@gameslate/sdk/testing';
import { describe, expect, it } from 'vitest';
import { SA_ALL_GROUPS, SA_TRACKED } from './evidence.js';
import { SA_BOSSES } from './bosses.js';
import { fakeSaMemory, fakeSaRam, type FakeSaRam } from './fixtures/fake-ram.js';
import { saPack } from './pack.js';
import { SA_LAND_ACTS } from './rooms.js';
import { readSaRaw, saState } from './source.js';
import { FLAG_ALL_CLEAR, FLAG_CLEAR_LAST } from './progress.js';
import { SA_STORIES, storyPlace, type SaStoryId } from './story.js';
import { SA_STORY_STEPS } from './walkthrough.js';

const cat = saPack.catalogue;
guardNotNull(cat.walkthrough, 'no walkthrough');
const walkthrough = cat.walkthrough;

/* story_records' index of each story (progress.h: a character's number, Tikal's for the last) */
const RECORD: Readonly<Record<SaStoryId, number>> = { sonic: 0, tails: 2, knuckles: 3, amy: 5, 'e-102': 6, big: 7, last: 4 };
const MODE_FIELD = 5;

const stateOf = (values: FakeSaRam): GameState => {
    const read = readSaRaw(fakeSaMemory(fakeSaRam({ gameMode: MODE_FIELD, stage: 26, ...values })));
    guardNotNull(read, 'no read');
    return saState(read, 1, SA_ALL_GROUPS);
};
const playing = (story: SaStoryId, at: readonly [number, number], flags: readonly number[] = [], others: FakeSaRam['stories'] = {}): GameState =>
    stateOf({
        character: story === 'last' ? 0 : RECORD[story],
        lastStory: story === 'last' ? 1 : 0,
        playedStory: RECORD[story],
        stories: { ...others, [RECORD[story]]: at },
        events: Object.fromEntries([...flags, ...(story === 'last' ? [FLAG_ALL_CLEAR] : [])].map(f => [f, 1])),
    });
const next = (state: GameState): WalkthroughStep | undefined => findNextStep(walkthrough, state, createEvaluationContext(cat, state))?.step;
const nextId = (state: GameState): string | undefined => next(state)?.id;

const SQUARE = 'station-square';
const RUINS = 'mystic-ruins';
const SHIP = 'egg-carrier';
const PAST = 'the-past';
type Row = readonly [section: number, seq: number, place: string];

/*
 * Where each story's scripts send the player, from reshaped/sonic-adventure's scripts of each
 * section (facts only): the place a wait names (story_wait_at, story_go_to, a point's own field), the
 * stage whose clear it asks for (stage_cleared), each from its section and seq up to the next row's.
 * Written from the scripts, not from the steps. Flags unset, as each wait begins.
 */
const SENT: Readonly<Record<SaStoryId, readonly Row[]>> = {
    sonic: [
        [0, 0, SQUARE], [1, 0, 'emerald-coast'], [1, 3, RUINS], [2, 6, SQUARE], [5, 3, RUINS], [6, 0, 'sky-chase-act-1'], [6, 1, SQUARE], [7, 0, 'twinkle-park'], [7, 1, SQUARE],
        [8, 0, 'speed-highway'], [8, 1, RUINS], [10, 0, 'red-mountain'], [10, 1, SHIP], [11, 0, 'sky-deck'], [11, 1, SHIP], [11, 12, RUINS], [13, 0, 'lost-world'], [13, 1, PAST],
        [14, 0, RUINS], [15, 0, 'final-egg'], [15, 1, RUINS],
    ],
    tails: [
        [0, 0, SQUARE], [1, 0, RUINS], [1, 6, 'casinopolis'], [2, 3, SQUARE], [4, 3, RUINS], [5, 0, 'sky-chase-act-1'], [5, 1, RUINS], [6, 0, 'sand-hill'], [6, 1, PAST], [7, 0, RUINS],
        [8, 0, 'sky-chase-act-2'], [8, 1, SHIP], [9, 0, 'sky-deck'], [9, 1, SHIP], [10, 0, SQUARE], [10, 4, 'speed-highway'], [10, 5, SQUARE], [10, 7, RUINS],
    ],
    knuckles: [
        [0, 0, RUINS], [1, 0, 'speed-highway'], [1, 4, 'casinopolis'], [2, 1, PAST], [3, 0, SQUARE], [3, 4, RUINS], [5, 0, 'lost-world'], [5, 1, PAST], [6, 0, RUINS], [7, 0, SHIP],
        [8, 0, 'sky-deck'], [8, 1, PAST], [9, 0, SHIP], [9, 6, RUINS],
    ],
    amy: [
        [0, 0, SQUARE], [1, 6, 'twinkle-park'], [1, 8, SQUARE], [2, 0, SHIP], [2, 5, 'hot-shelter'], [3, 1, PAST], [4, 0, SHIP], [5, 0, RUINS], [6, 3, 'final-egg'], [7, 1, SHIP],
    ],
    'e-102': [
        [0, 0, RUINS], [0, 3, 'final-egg'], [0, 5, RUINS], [0, 10, SHIP], [2, 0, 'emerald-coast'], [3, 1, PAST], [4, 0, SHIP], [5, 0, RUINS], [7, 0, 'red-mountain'], [7, 1, SHIP],
        [8, 1, 'hot-shelter'], [8, 3, SHIP],
    ],
    big: [
        [0, 0, RUINS], [1, 0, SQUARE], [1, 6, 'twinkle-park'], [1, 7, SQUARE], [2, 3, RUINS], [3, 0, 'emerald-coast'], [4, 1, 'hot-shelter'], [5, 1, PAST], [6, 0, SHIP], [7, 0, RUINS],
    ],
    last: [[0, 0, RUINS], [2, 0, PAST], [3, 0, RUINS]],
};
/* the last seq each section's script waits at or runs */
const LAST_SEQ = 17;
const SECTIONS: Readonly<Record<SaStoryId, number>> = { sonic: 16, tails: 12, knuckles: 12, amy: 9, 'e-102': 9, big: 8, last: 4 };

const stepOf = (story: SaStoryId, id: string | undefined) => SA_STORY_STEPS[story].find(s => `next-${story}-${s.id}` === id);

describe('SA-39: Next follows the story being played', () => {
    it.each(SA_STORIES)('SA-39: at every step of the %s story it sends the player where the game waits for them', story => {
        for (let section = 0; section < SECTIONS[story]; section++) {
            for (let seq = -1; seq <= LAST_SEQ; seq++) {
                const at = storyPlace(section, seq);
                const sent = SENT[story].filter(([s, q]) => storyPlace(s, q) <= at).at(-1);
                const id = nextId(playing(story, [section, seq]));
                /* the one step before a story's own: only until its script first runs */
                if (story === 'last' && at === 0) expect(id).toBe('next-last-start');
                else expect(stepOf(story, id)?.at, `${section}/${seq}: ${id}`).toBe(sent?.[2]);
            }
        }
    });

    it.each(SA_STORIES)('SA-39: every step of the %s story is Next in its turn, and is all that holds the story back when it’s the only one left', story => {
        const steps = SA_STORY_STEPS[story];
        const flags = steps.flatMap(s => (s.flag === undefined ? [] : [s.flag]));
        let from: readonly [number, number] = story === 'last' ? [0, 1] : [0, 0];
        for (const [i, step] of steps.entries()) {
            const id = `next-${story}-${step.id}`;
            const before = flags.filter(f => steps.slice(0, i).some(s => s.flag === f));
            expect(nextId(playing(story, from, before)), id).toBe(id);
            expect(nextId(playing(story, from, flags.filter(f => f !== step.flag))), `${id}, the rest done`).toBe(id);
            if (step.until === 'end') continue;
            /* the wait over: never Next again, whatever its flag says */
            expect(nextId(playing(story, step.until, before)), `past ${id}`).not.toBe(id);
            const after = steps[i + 1]?.until;
            if (after !== 'end' && after !== undefined && storyPlace(...after) === storyPlace(...step.until)) continue;
            from = step.until;
        }
    });

    it('SA-39: a stage cleared or a stone set moves Next on before the story’s record does', () => {
        expect(nextId(playing('sonic', [2, 5]))).toBe('next-sonic-wind-stone');
        expect(nextId(playing('sonic', [2, 5], [149]))).toBe('next-sonic-windy-valley');
        expect(nextId(playing('sonic', [2, 5], [149, 167]))).toBe('next-sonic-sewer');
    });

    /* the flags the scripts wait on for a thing carried, opened or beaten (event_flags.h's numbers), beside the stages' */
    const THINGS: Readonly<Record<SaStoryId, readonly number[]>> = {
        sonic: [135, 140, 149, 151, 152, 153, 160],
        tails: [212, 214, 215, 219],
        knuckles: [272, 279, 281],
        amy: [331, 337],
        'e-102': [393, 401, 403],
        big: [461, 462],
        last: [],
    };
    it.each(SA_STORIES)('SA-39: each thing the %s story asks for ends its step the moment its flag is set', story => {
        const steps = SA_STORY_STEPS[story];
        const things = steps.filter(s => s.flag !== undefined && s.id !== s.at);
        expect(things.map(s => s.flag).sort()).toEqual([...THINGS[story]]);
        for (const step of things) {
            const i = steps.indexOf(step);
            /* the last moment the record alone would still hold it */
            const until = step.until === 'end' ? [99, 0] as const : step.until;
            const at = [until[1] > 0 ? until[0] : until[0] - 1, until[1] > 0 ? until[1] - 1 : LAST_SEQ] as const;
            const before = steps.slice(0, i).flatMap(s => (s.flag === undefined ? [] : [s.flag]));
            expect(nextId(playing(story, at, before)), step.id).toBe(`next-${story}-${step.id}`);
            expect(nextId(playing(story, at, [...before, step.flag ?? -1])), step.id).not.toBe(`next-${story}-${step.id}`);
        }
    });

    it('SA-39: ships: the story’s records are read', () => expect(SA_TRACKED.has('story')).toBe(true));
});

describe('SA-40: only the story being played, then what is left', () => {
    /* Sonic part way, Tails part way, Knuckles not begun */
    const OTHERS = { 0: [5, 4], 2: [8, 6], 6: [-1, 0] } as const;
    it('SA-40: another story’s next step never shows, and its own steps told stay ticked', () => {
        const state = playing('knuckles', [6, 0], [], OTHERS);
        expect(nextId(state)).toBe('next-knuckles-altar');
        const context = createEvaluationContext(cat, state);
        const all = walkthrough.chapters.flatMap(c => c.steps);
        const says = (id: string) => {
            const step = all.find(s => s.id === id);
            guardNotNull(step?.done, `no step ${id}`);
            return evaluate(step.done, state, context);
        };
        expect(says('next-sonic-windy-valley')).toBe('met');
        expect(says('next-sonic-ice-cap')).toBe('met');
        expect(says('next-sonic-station-fights')).toBe('unknown');
        expect(says('next-e-102-ending')).toBe('met');
        expect(says('next-knuckles-to-the-ship')).toBe('unmet');
    });

    it('SA-40: a finished story says to finish the others, then the last story, then nothing is left', () => {
        const ended = { 0: [-1, 0], 2: [-1, 0], 3: [-1, 0], 5: [-1, 0], 6: [-1, 0], 7: [-1, 0] } as const;
        expect(nextId(playing('sonic', [-1, 0], [], { 2: [1, 3] }))).toBe('next-six-all');
        expect(nextId(playing('sonic', [-1, 0], [FLAG_ALL_CLEAR], ended))).toBe('next-last-start');
        const over = playing('sonic', [-1, 0], [FLAG_ALL_CLEAR, FLAG_CLEAR_LAST], { ...ended, 4: [3, 2] });
        expect(next(over)).toBeUndefined();
        const context = createEvaluationContext(cat, over);
        for (const step of walkthrough.chapters.flatMap(c => c.steps)) {
            guardNotNull(step.done, `${step.id} has no done`);
            expect(evaluate(step.done, over, context), step.id).toBe('met');
        }
    });

    it('SA-40: the last story played again is followed again, and left again reads as told', () => {
        const flags = [FLAG_ALL_CLEAR, FLAG_CLEAR_LAST];
        const ended = { 2: [-1, 0], 3: [-1, 0], 5: [-1, 0], 6: [-1, 0], 7: [-1, 0] } as const;
        expect(nextId(playing('last', [1, 7], flags, { 0: [-1, 0], ...ended }))).toBe('next-last-island');
        expect(next(playing('sonic', [-1, 0], flags, { ...ended, 4: [1, 7] }))).toBeUndefined();
    });

    it('SA-40: in the menus and a demo nothing is read, so there is no Next and no step reads as left', () => {
        for (const values of [{ gameMode: 11 }, { gameMode: 4, demoPlaying: 1 }]) {
            const state = stateOf({ ...values, playedStory: 0, stories: { 0: [5, 4] } });
            expect(next(state)).toBeUndefined();
            const context = createEvaluationContext(cat, state);
            for (const step of walkthrough.chapters.flatMap(c => c.steps)) if (step.done) expect(evaluate(step.done, state, context), step.id).toBe('unknown');
        }
    });

    it('SA-40: a trial, which tells no story, says only what is left of the six', () => {
        expect(nextId(stateOf({ gameMode: 9, stage: 1, stories: { 0: [5, 4] } }))).toBe('next-six-all');
    });
});

describe('SA-41: what a step says', () => {
    const steps = SA_STORIES.flatMap(s => SA_STORY_STEPS[s]);
    it('SA-41: no title names a boss, or anyone met on the way', () => {
        const names = [...SA_BOSSES.map(b => b.name), 'Eggman', 'Robotnik', 'Chaos', 'Froggy', 'Sonic', 'Tails', 'Knuckles', 'Amy', 'Gamma', 'Beta', 'Tikal', 'ZERO'];
        for (const s of steps) for (const n of names) expect(s.title, `${s.id} names ${n}`).not.toMatch(new RegExp(`\\b${n}\\b`));
    });

    it('SA-41: every area a step names is one the Map has, in a field', () => {
        const FIELD_ACTS: Readonly<Record<string, number>> = { [SQUARE]: 26, [RUINS]: 33 };
        let named = 0;
        for (const s of steps)
            for (const [, n] of s.text.matchAll(/\barea (\d)/g)) {
                named++;
                const stage = FIELD_ACTS[s.at];
                expect(Number(n), s.text).toBeLessThanOrEqual(stage === undefined ? 6 : (SA_LAND_ACTS.get(stage) ?? 6));
                expect(Number(n)).toBeGreaterThan(0);
            }
        expect(named).toBeGreaterThan(40);
    });

    it('SA-41: a step in the past links to no place: its name would tell a turn', () => {
        for (const c of walkthrough.chapters) for (const s of c.steps) expect(s.locationId, s.id).not.toBe(PAST);
    });

    it('SA-41: played through as Next, it names nothing the pack still holds back', () => {
        const { seen, told } = playAsNext(cat);
        expect(seen.length).toBeGreaterThan(100);
        expect(told).toEqual([]);
    });
});
