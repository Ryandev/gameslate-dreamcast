import type { GameMemory } from '@mabelguide/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { SA_SYMBOLS as S } from './addresses.js';
import { SA_ALL_GROUPS } from './evidence.js';
import { fakeSaMemory, fakeSaRam, type FakeSaRam } from './fixtures/fake-ram.js';
import { readSaRaw, saState } from './source.js';
import { STORY_ENDED, storyPlace } from './story.js';

const countersOf = (values: FakeSaRam) => {
    const read = readSaRaw(fakeSaMemory(fakeSaRam({ gameMode: 5, stage: 26, ...values })));
    if (!read) throw new Error('no read');
    return Object.fromEntries(Object.entries(saState(read, 1, SA_ALL_GROUPS).counters ?? {}).filter(([id]) => /^(told|played)-/.test(id)));
};

describe('SA-39: how far each story has been told', () => {
    it('SA-39: reads each story’s own record, and the played one’s twice', () => {
        /* a different place in every record, the two no story uses (1, 4 when not the last's) too */
        const stories = { 0: [1, 2], 1: [9, 9], 2: [3, 4], 3: [5, 6], 4: [2, 1], 5: [7, 8], 6: [-1, 3], 7: [4, -1] } as const;
        const told = { 'told-sonic': 103, 'told-tails': 305, 'told-knuckles': 507, 'told-amy': 709, 'told-e-102': STORY_ENDED, 'told-big': 400, 'told-last': 202 };
        expect(countersOf({ stories })).toEqual(told);
        expect(countersOf({ stories, playedStory: 5 })).toEqual({ ...told, 'played-amy': 709 });
        expect(countersOf({ stories, playedStory: 4 })).toEqual({ ...told, 'played-last': 202 });
    });

    it('SA-39: a story only goes up: a section waiting to begin is before its first step, an ended one is past them all', () => {
        const places = [storyPlace(0, -1), storyPlace(0, 0), storyPlace(0, 1), storyPlace(4, 16), storyPlace(5, -1), storyPlace(5, 0), storyPlace(5, 1), storyPlace(15, 1), storyPlace(-1, 0)];
        expect(places).toEqual([...places].sort((a, b) => a - b));
        expect(new Set(places).size).toBe(places.length);
    });

    it.each([
        ['between two records', S.story_records + 13],
        ['Dr. Eggman’s record, which no story has', S.story_records + 12],
        ['outside RAM', 0x12345678],
    ])('SA-39: says a player_record %s, rather than guess the story', (_, playedPointer) => {
        expect(() => countersOf({ playedPointer })).toThrow(/player_record/);
    });

    it.each([
        ['the stories’ records', S.story_records],
        ['which story is played', S.player_record],
    ])('SA-39: gives no sample when the read of %s fails', (_, blocked) => {
        const memory = fakeSaMemory(fakeSaRam());
        const failing: GameMemory = { ...memory, read: (a, n) => (a === BigInt(blocked) ? null : memory.read(a, n)) };
        expect(readSaRaw(memory)).toBeTruthy();
        expect(readSaRaw(failing)).toBeNull();
    });
});
