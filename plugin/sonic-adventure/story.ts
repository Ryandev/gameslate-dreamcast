import { guard, type Bytes, type Condition } from '@mabelguide/sdk';
import { eventFlag } from './pins.js';
import { SA_STORY_CHARACTERS, type SaStoryCharacter } from './progress.js';

/*
 * How far each character's story has been told, by the game's own record of it (facts only, from
 * reshaped/sonic-adventure: src/progress/progress.h's struct story_record, progress.c's
 * story_next_section and story_next_seq, story.c's section tables). A story runs in sections, and
 * a section's script in steps (`seq`): the script waits at each step for the player to reach a place,
 * clear a stage or win a fight, then goes on to the next. Nothing the player uses up or walks away
 * from takes a step back.
 */

/** Every story with a record: the six characters', and the last story's. */
export const SA_STORIES = [...SA_STORY_CHARACTERS, 'last'] as const;
export type SaStoryId = (typeof SA_STORIES)[number];

/** struct story_record (progress.h): the bytes of one, and the fields read. */
export const SA_STORY_RECORD = { bytes: 12, count: 8, seq: 2 /* Sint16 */, section: 4 /* Sint16 */ } as const;

/* story_records' index: the character's number (player.h), the last story running as Tikal's */
const RECORD_OF: Readonly<Record<SaStoryId, number>> = { sonic: 0, tails: 2, knuckles: 3, amy: 5, 'e-102': 6, big: 7, last: 4 };

/* sections run to 15 and a section's steps to 16, from -1, so a place in a story is one rising number */
const SECTION_STEP = 100;
/** Past every section: the story has ended (the record's section is -1). */
export const STORY_ENDED = 10_000;

/** A place in a story as one number that only rises as the story is told. A section moved on to but not
 * begun (seq -1) comes before its first step: it begins only once the player is in its field
 * (progress.c's story_start_act), so a stage or a fight on the way there is played at -1. */
export const storyPlace = (section: number, seq: number): number => (section < 0 ? STORY_ENDED : section * SECTION_STEP + seq + 1);

/** The counter holding how far a story has been told, read whoever is playing. */
export const toldCounter = (story: SaStoryId): string => `told-${story}`;
/** The same for the story being played only: absent for the others, so what they have left is
 * unknown, never the player's next step. */
export const playedCounter = (story: SaStoryId): string => `played-${story}`;

/** The story whose record `player_record` points at (story_begin sets it), or undefined where it
 * points at no story's (0 with none being told: a trial). */
export function storyOfRecord(pointerOffset: number): SaStoryId {
    const story = SA_STORIES.find(s => RECORD_OF[s] * SA_STORY_RECORD.bytes === pointerOffset);
    guard(story !== undefined, () => `sonic-adventure: player_record is ${pointerOffset} bytes into story_records, no story's record`);
    return story;
}

/** The stories' counters, from the records and the story being played (null for none). */
export function storyCounters(records: Bytes, played: SaStoryId | null): Record<string, number> {
    const out: Record<string, number> = {};
    for (const story of SA_STORIES) {
        const at = RECORD_OF[story] * SA_STORY_RECORD.bytes;
        const place = storyPlace(records.readInt16LE(at + SA_STORY_RECORD.section), records.readInt16LE(at + SA_STORY_RECORD.seq));
        out[toldCounter(story)] = place;
        if (story === played) out[playedCounter(story)] = place;
    }
    return out;
}

/** Whether a story has been told as far as a place: true for any story told that far, false only
 * for the one being played, unknown for the rest. */
export const toldTo = (story: SaStoryId, place: number): Condition => ({
    any: [
        { counter: toldCounter(story), gte: place },
        { counter: playedCounter(story), gte: place },
    ],
});

/** An event flag of the story being played: unknown, not unset, for a story that isn't. */
export const playedFlag = (story: SaStoryCharacter, flag: number): Condition => ({
    all: [{ counter: playedCounter(story), gte: 0 }, eventFlag(flag)],
});
