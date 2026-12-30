import { createEvaluationContext, evaluate, findNextStep, guardNotNull, type GameState, type WalkthroughStep } from '@mabelguide/sdk';
import { playAsNext } from '@mabelguide/sdk/testing';
import { describe, expect, it } from 'vitest';
import { SA_ALL_GROUPS, SA_TRACKED } from './evidence.js';
import { SA_BOSSES } from './bosses.js';
import { fakeSaMemory, fakeSaRam, type FakeSaRam } from './fixtures/fake-ram.js';
import { saPack } from './pack.js';
import { SA_LAND_ACTS } from './rooms.js';
import { readSaRaw, saState } from './source.js';
import { FLAG_ALL_CLEAR, FLAG_CLEAR_LAST } from './progress.js';
import { SA_STORIES, type SaStoryId } from './story.js';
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
/* the last fight's place, which no step links to (SA-41) */
const LAST_FIGHT = 'perfect-chaos';
/** What the player is to do from a section and seq on; with a flag, from the moment it is set there. */
type Row = readonly [section: number, seq: number, step: string, place: string, flag?: number];

/*
 * What each story waits for, written by hand from reshaped/sonic-adventure's scripts of each section
 * (facts only) and never from the steps, so a wait that moves by one seq fails here. A row starts where
 * the wait before it is met: `story_wait_at`, `stage_cleared`, a point reached, `battle_start`'s win. A
 * section starts at -1, where story_next_section leaves it, and a stage it goes to is played there;
 * seq 0 is its field loaded. A flag's row is the number the scripts or the object sets (progress.h).
 */
const WAITS: Readonly<Record<SaStoryId, readonly Row[]>> = {
    sonic: [
        /* opening: the station act's event, then Chaos 0 */
        [0, -1, 'start', SQUARE],
        /* beach: 2 waits for Emerald Coast */
        [1, 0, 'emerald-coast', 'emerald-coast'],
        [1, 2, 'workshop', RUINS, 166],
        /* mobile1_windy: 1 the workshop, 3 the fight, 5 Windy Valley (its entrance the wind stone's) */
        [1, 3, 'workshop', RUINS],
        [2, 2, 'workshop-fight', RUINS],
        [2, 4, 'wind-stone', RUINS],
        [2, 5, 'windy-valley', 'windy-valley', 149],
        [2, 5, 'sewer', SQUARE, 167],
        /* sewer: 1 the station act, 2 the sewer and out to the office act, 4 Casinopolis */
        [2, 6, 'sewer', SQUARE],
        [3, 3, 'casino-doors', SQUARE],
        [3, 4, 'casinopolis', 'casinopolis', 135],
        [3, 4, 'ice-stone', SQUARE, 168],
        /* wake: goes to Mystic Ruins, where the next section begins and the rock opens */
        [3, 5, 'ice-stone', SQUARE],
        /* icecap_shooting: 2 Ice Cap and back by the station, 3 to 9 the two fights, 10 the workshop */
        [5, 0, 'ice-cave', RUINS],
        [5, 2, 'ice-cap', 'ice-cap', 152],
        [5, 2, 'station-fights', RUINS, 172],
        [5, 3, 'station-fights', RUINS],
        [5, 10, 'workshop-again', RUINS],
        [6, -1, 'sky-chase-act-1', 'sky-chase-act-1'],
        [6, -1, 'casino-area', SQUARE, 181],
        /* amy: 2 the casino act, 3 the lift */
        [6, 1, 'casino-area', SQUARE],
        [6, 3, 'park-lift', SQUARE],
        /* twinkle: 0 Twinkle Park, 1 to 3 the card, until the game goes to Speed Highway */
        [7, -1, 'twinkle-park', 'twinkle-park'],
        [7, 0, 'card', SQUARE, 169],
        [7, 1, 'card', SQUARE],
        [7, 3, 'speed-highway', 'speed-highway', 140],
        /* highway: 0 Speed Highway, then the casino act; 1 the train */
        [8, -1, 'speed-highway', 'speed-highway'],
        [8, 0, 'casino-area-again', SQUARE, 170],
        [8, 1, 'train-to-ruins', RUINS],
        /* mountain_shooting2: 3 the island, until the game goes to Red Mountain */
        [9, 0, 'mountain-gate', RUINS],
        [9, 3, 'red-mountain', 'red-mountain', 153],
        [10, -1, 'red-mountain', 'red-mountain'],
        [10, -1, 'sky-chase-act-2', 'sky-chase-act-2', 171],
        [10, -1, 'deck', SHIP, 182],
        /* skydeck: 1 to 4 along the deck until the ship changes, 5 to 8 to the hatch */
        [10, 1, 'deck', SHIP],
        [10, 5, 'to-sky-deck', SHIP],
        [11, -1, 'sky-deck', 'sky-deck'],
        [11, -1, 'upper-deck', SHIP, 173],
        /* chaos6: 1 to 6 the upper deck's fight, 7 and 8 the control room, 10 the deck, 11 the fight there */
        [11, 1, 'upper-deck', SHIP],
        [11, 7, 'ship-shape', SHIP],
        [11, 9, 'deck-fight', SHIP],
        [11, 12, 'jungle', RUINS],
        /* lost_world ends at once for the temple; fire: 2 the shrine */
        [13, -1, 'lost-world', 'lost-world'],
        [13, -1, 'past', PAST, 174],
        [13, 1, 'past', PAST],
        /* final_egg: 3 until the game goes to Final Egg; ending: 0 Final Egg */
        [14, -1, 'base-gate', RUINS],
        [14, 3, 'final-egg', 'final-egg', 160],
        [15, -1, 'final-egg', 'final-egg'],
        [15, 0, 'ending', RUINS, 175],
        [15, 1, 'ending', RUINS],
    ],
    tails: [
        [0, -1, 'start', SQUARE],
        /* mobile1_windy, as Sonic's */
        [1, -1, 'workshop', RUINS],
        [1, 2, 'workshop-fight', RUINS],
        [1, 4, 'wind-stone', RUINS],
        [1, 5, 'windy-valley', 'windy-valley', 212],
        [1, 5, 'casinopolis', 'casinopolis', 225],
        /* casino: 2 Casinopolis; wake: goes to Mystic Ruins */
        [1, 6, 'casinopolis', 'casinopolis'],
        [2, 2, 'ice-stone', SQUARE, 226],
        [2, 3, 'ice-stone', SQUARE],
        /* icecap_shooting, as Sonic's */
        [4, 0, 'ice-cave', RUINS],
        [4, 2, 'ice-cap', 'ice-cap', 215],
        [4, 2, 'station-fights', RUINS, 228],
        [4, 3, 'station-fights', RUINS],
        [4, 10, 'workshop-again', RUINS],
        [5, -1, 'sky-chase-act-1', 'sky-chase-act-1'],
        [5, -1, 'jungle', RUINS, 234],
        /* lose_sand_board: 1 the jungle's event, 3 the station's, 4 the jungle's west, 5 until Sand Hill */
        [5, 1, 'jungle', RUINS],
        [5, 4, 'to-sand-hill', RUINS],
        [6, -1, 'sand-hill', 'sand-hill'],
        [6, -1, 'badge', PAST, 230],
        /* tikal: 2 the badge, 3 the point beyond it */
        [6, 1, 'badge', PAST],
        [6, 2, 'village', PAST, 219],
        [6, 3, 'village', PAST],
        /* shooting2: 2 the workshop */
        [7, -1, 'workshop-night', RUINS],
        [8, -1, 'sky-chase-act-2', 'sky-chase-act-2'],
        [8, -1, 'deck', SHIP, 235],
        /* skydeck, as Sonic's; escape: 1 to 7 the upper deck's fight */
        [8, 1, 'deck', SHIP],
        [8, 5, 'to-sky-deck', SHIP],
        [9, -1, 'sky-deck', 'sky-deck'],
        [9, -1, 'upper-deck', SHIP, 229],
        [9, 1, 'upper-deck', SHIP],
        /* highway: 0 to 3 scenes, 4 Speed Highway, then the casino act; 5 and 6 the fight */
        [10, -1, 'city-again', SQUARE],
        [10, 4, 'speed-highway', 'speed-highway'],
        [10, 4, 'casino-area', SQUARE, 227],
        [10, 5, 'casino-area', SQUARE],
        [10, 7, 'ending', RUINS],
    ],
    knuckles: [
        [0, -1, 'start', RUINS],
        /* highway: 3 Speed Highway, 4 the casino act, until the game goes to Casinopolis */
        [1, -1, 'speed-highway', 'speed-highway'],
        [1, 3, 'casinopolis', 'casinopolis', 288],
        [1, 4, 'casinopolis', 'casinopolis'],
        [2, -1, 'past-village', PAST, 287],
        /* tikal: 2 the point in the village */
        [2, 1, 'past-village', PAST],
        /* chaos2: 0 the casino act, 2 the hotel, 3 the fight */
        [3, -1, 'hotel', SQUARE],
        [3, 3, 'hotel-lift', SQUARE],
        /* mountain_chaos4: 5 Red Mountain (the cages need the claw), 6 to 12 the two fights, 14 the temple */
        [3, 4, 'claw', RUINS],
        [4, 5, 'mountain-gate', RUINS, 281],
        [4, 5, 'red-mountain', 'red-mountain', 272],
        [4, 5, 'station-fights', RUINS, 289],
        [4, 6, 'station-fights', RUINS],
        [4, 13, 'statues', RUINS],
        [4, 14, 'lost-world', 'lost-world', 279],
        [5, -1, 'lost-world', 'lost-world'],
        [5, -1, 'past-shrine', PAST, 290],
        /* chaos: 2 the shrine's top */
        [5, 1, 'past-shrine', PAST],
        /* m_emerald: 1 the island, 4 the base's gate */
        [6, -1, 'altar', RUINS],
        [6, 4, 'to-the-ship', RUINS],
        /* skydeck: 2 to 4 along the deck and up, 6 and 7 the pool's hatch */
        [7, -1, 'deck', SHIP],
        [7, 5, 'pool', SHIP],
        [8, -1, 'sky-deck', 'sky-deck'],
        [8, -1, 'past-fire', PAST, 294],
        /* fire: 2 the point; chaos6: 3 the deck, 5 the fight */
        [8, 1, 'past-fire', PAST],
        [9, -1, 'deck-fight', SHIP],
        [9, 6, 'ending', RUINS],
    ],
    amy: [
        [0, -1, 'start', SQUARE],
        /* sonic: 4 the casino act, 5 the lift, 7 Twinkle Park, 8 the station act */
        [1, 4, 'casino-area', SQUARE],
        [1, 5, 'park-lift', SQUARE],
        [1, 6, 'twinkle-park', 'twinkle-park'],
        [1, 7, 'after-park', SQUARE, 342],
        [1, 8, 'after-park', SQUARE],
        /* mogura: 3 the next room, 4 the hammer won, 6 the hall, until the game goes to Hot Shelter */
        [2, -1, 'cell', SHIP],
        [2, 4, 'hammer', SHIP],
        [2, 4, 'hot-shelter', 'hot-shelter', 331],
        [2, 5, 'hot-shelter', 'hot-shelter'],
        [3, -1, 'past', PAST, 343],
        /* tikal: 2 the way out, 3 the shrine */
        [3, 1, 'past', PAST],
        /* sink: 1 the pool, 2 the upper deck; birds: scenes on to Mystic Ruins */
        [4, -1, 'ship-decks', SHIP],
        [5, -1, 'to-the-ruins', RUINS],
        /* mr_final_egg: 1 the jungle's gate, 2 the gate open, 3 until the game goes to Final Egg */
        [6, 1, 'jungle', RUINS],
        [6, 2, 'base-gate', RUINS],
        [6, 2, 'final-egg', 'final-egg', 337],
        [6, 3, 'final-egg', 'final-egg'],
        [7, 0, 'raft', SHIP, 344],
        /* zero: 1 the ship, 3 the fight */
        [7, 1, 'raft', SHIP],
        [8, 2, 'deck-fight', SHIP],
        [8, 4, 'ending', SHIP],
    ],
    'e-102': [
        /* birth_e101: 2 the training door, 4 Final Egg, 5 the report, 9 the fight */
        [0, -1, 'base', RUINS],
        [0, 3, 'final-egg', 'final-egg'],
        [0, 4, 'base-again', RUINS, 415],
        [0, 5, 'base-again', RUINS],
        [0, 10, 'orders', SHIP],
        /* beach: 1 until the game goes to Emerald Coast */
        [2, -1, 'emerald-coast', 'emerald-coast'],
        [3, -1, 'past', PAST, 411],
        [3, 1, 'past', PAST],
        /* amy: 6 the cells, 9 the booster, 11 to 15 the upper deck's fight */
        [4, -1, 'cells', SHIP],
        [4, 7, 'booster', SHIP],
        [4, 9, 'upper-deck', SHIP, 393],
        [4, 10, 'upper-deck', SHIP],
        /* windy ends at once; mountain: 0 Windy Valley, 1 until the game goes to Red Mountain */
        [5, -1, 'wind-stone', RUINS],
        [6, 0, 'windy-valley', 'windy-valley', 401],
        [6, 0, 'mountain-gate', RUINS, 412],
        [6, 1, 'mountain-gate', RUINS],
        [6, 1, 'red-mountain', 'red-mountain', 403],
        /* go_egg_carrier: 0 Red Mountain, then the raft */
        [7, -1, 'red-mountain', 'red-mountain'],
        [7, 0, 'raft', SHIP, 413],
        [7, 1, 'raft', SHIP],
        /* e101r: 0 the ship, 2 Hot Shelter, 4 the deck, 6 the fight */
        [8, 1, 'hot-shelter', 'hot-shelter'],
        [8, 2, 'deck-fight', SHIP, 414],
        [8, 3, 'deck-fight', SHIP],
        [8, 7, 'ending', SHIP],
    ],
    big: [
        [0, -1, 'start', RUINS],
        /* twinkle: 2 the office act, 3 the sewer, 4 the station act, 6 Twinkle Park, 9 until Mystic Ruins */
        [1, -1, 'city-hall', SQUARE],
        [1, 3, 'sewer', SQUARE],
        [1, 6, 'twinkle-park', 'twinkle-park'],
        [1, 6, 'ice-stone', SQUARE, 471],
        [1, 7, 'ice-stone', SQUARE],
        /* icecap: 2 Ice Cap, 3 the station act; its section begins as the game goes there */
        [2, -1, 'ice-cave', RUINS],
        [2, 2, 'ice-cap', 'ice-cap', 462],
        [2, 2, 'station', RUINS, 472],
        [2, 3, 'station', RUINS],
        /* beach: 2 until the game goes to Emerald Coast; hot_shelter: 2 until Hot Shelter */
        [3, -1, 'emerald-coast', 'emerald-coast'],
        [4, 0, 'hot-shelter', 'hot-shelter', 469],
        [4, 1, 'hot-shelter', 'hot-shelter'],
        [5, -1, 'past', PAST, 470],
        [5, 1, 'past', PAST],
        /* chaos6: 3 the deck, 5 the fight, 7 the deck's end */
        [6, -1, 'deck-fight', SHIP],
        [6, 6, 'plane', SHIP],
        [7, -1, 'ending', RUINS],
    ],
    last: [
        /* opening_2: 0 to 6 scenes, 7 the point on the island */
        [0, -1, 'scenes', RUINS],
        [1, 7, 'island', RUINS],
        /* angry: 1, 3 and 4 the points at the shrine */
        [2, -1, 'past', PAST],
        /* chaos_emerald: 0 a scene, 1 the jungle, 2 the fight, which the record stays past (seq 3) */
        [3, -1, 'jungle', RUINS],
        [3, 2, 'end', LAST_FIGHT],
    ],
};
/* the last seq any section's script waits at or runs */
const LAST_SEQ = 17;
const SECTIONS: Readonly<Record<SaStoryId, number>> = { sonic: 16, tails: 12, knuckles: 12, amy: 9, 'e-102': 9, big: 8, last: 4 };

describe('SA-39: Next follows the story being played', () => {
    it.each(SA_STORIES)('SA-39: at every step of the %s story it is what the game waits for there', story => {
        const rows = WAITS[story].filter(([, , , , flag]) => flag === undefined);
        for (let section = 0; section < SECTIONS[story]; section++)
            for (let seq = -1; seq <= LAST_SEQ; seq++) {
                const wait = rows.filter(([s, q]) => s < section || (s === section && q <= seq)).at(-1);
                expect(nextId(playing(story, [section, seq])), `${section}/${seq}`).toBe(`next-${story}-${wait?.[2]}`);
            }
    });

    it.each(SA_STORIES)('SA-39: in the %s story, what the player clears, opens or takes moves Next on the moment its flag is set', story => {
        const set: number[] = [];
        for (const [section, seq, step, , flag] of WAITS[story]) {
            if (flag === undefined) continue;
            expect(nextId(playing(story, [section, seq], set)), `${section}/${seq} before ${flag}`).not.toBe(`next-${story}-${step}`);
            set.push(flag);
            expect(nextId(playing(story, [section, seq], set)), `${section}/${seq} with ${flag}`).toBe(`next-${story}-${step}`);
        }
        /* and no step ends on a flag these rows don't know */
        expect(SA_STORY_STEPS[story].flatMap(s => (s.flag === undefined ? [] : [s.flag])).sort()).toEqual(set.sort());
    });

    it.each(SA_STORIES)('SA-39: every wait of the %s story has its step, in the order the scripts come to them, with its place', story => {
        const told = WAITS[story].filter(([, , step], i, all) => step !== all[i - 1]?.[2]).map(([, , step, place]) => [step, place]);
        expect(SA_STORY_STEPS[story].map(s => [s.id, s.at])).toEqual(told);
    });

    it('SA-39: a stage cleared or a stone set moves Next on before the story’s record does', () => {
        expect(nextId(playing('sonic', [2, 5]))).toBe('next-sonic-wind-stone');
        expect(nextId(playing('sonic', [2, 5], [149]))).toBe('next-sonic-windy-valley');
        expect(nextId(playing('sonic', [2, 5], [149, 167]))).toBe('next-sonic-sewer');
    });

    it.each([
        ['sonic', [4, 2], [5, 0]],
        ['tails', [3, 2], [4, 0]],
        ['big', [1, 9], [2, 0]],
    ] as const)('SA-39: %s’s Ice Stone is set on its stand only after Next has said where: arriving with it is enough', (story, fetching, arrived) => {
        expect(nextId(playing(story, fetching))).toBe(`next-${story}-ice-stone`);
        expect(nextId(playing(story, arrived))).toBe(`next-${story}-ice-cave`);
        /* lock.c sets the stone's own flag as it sinks into the stand, just before the cave opens */
        expect(nextId(playing(story, arrived, [{ sonic: 151, tails: 214, big: 461 }[story]]))).toBe(`next-${story}-ice-cave`);
    });

    it('SA-39: ships: the story’s records are read', () => expect(SA_TRACKED.has('story')).toBe(true));
});

const SIX_LEFT = 'Six characters each have a story. Go back to the title and pick a character whose story isn’t finished: Missions, under Stories, shows how far each has come.';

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

    it.each([
        ['a trial, with no story finished', () => stateOf({ gameMode: 9, stage: 1, stories: { 0: [5, 4] } })],
        ['a story’s end', () => playing('sonic', [-1, 0], [], { 2: [1, 3] })],
    ])('SA-40: after %s, it says what is left of the six in words true of both', (_, state) => {
        const step = next(state());
        expect(step?.id).toBe('next-six-all');
        expect(step?.title).toBe('Finish the six stories');
        expect(step?.text).toBe(SIX_LEFT);
    });

    it('SA-40: the last story begun and left part way sends the player back to the title for it', () => {
        const ended = { 2: [-1, 0], 3: [-1, 0], 5: [-1, 0], 6: [-1, 0], 7: [-1, 0] } as const;
        for (const at of [[0, 0], [0, 1], [1, 7], [2, 3], [3, 3]] as const) {
            expect(nextId(playing('sonic', [-1, 0], [FLAG_ALL_CLEAR], { ...ended, 4: at })), at.join('/')).toBe('next-last-start');
            expect(nextId(stateOf({ gameMode: 9, stage: 1, stories: { 0: [-1, 0], ...ended, 4: at }, events: { [FLAG_ALL_CLEAR]: 1 } })), at.join('/')).toBe('next-last-start');
        }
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

    it('SA-41: a step in the past, and the last fight, link to no place: the name would tell a turn', () => {
        for (const c of walkthrough.chapters) for (const s of c.steps) expect([PAST, LAST_FIGHT], s.id).not.toContain(s.locationId);
    });

    it('SA-41: played through as Next, it names nothing the pack still holds back', () => {
        const { seen, told } = playAsNext(cat);
        expect(seen.length).toBeGreaterThan(100);
        expect(told).toEqual([]);
    });
});
