import type { GameState } from '@gameslate/sdk';
import { EMBLEM_TOTAL } from './missions.js';
import { EMBLEM_SET, FIELD_EMBLEM_PICKUPS, fieldEmblemNumber } from './pins.js';
import { SA_STAGES } from './places.js';
import { emblemStages, gradeGoal, SA_GRADES, SA_STORY_CHARACTERS, stageEmblem, stageMissionId, type SaGrade, type SaStoryCharacter } from './progress.js';
import { CHARACTER_NAMES } from './source.js';

/*
 * What the AI is told of the player's emblems where they are: the next one the played character
 * can win in this stage and what it asks, or how many of the field's emblems are left. The chat
 * chips ask about them (pack.ts).
 */

/* the fields with emblems lying in them: Station Square, the Egg Carrier, Mystic Ruins. The Past
 * (34) shares Mystic Ruins' numbers in emblem_step but places none of its own */
const FIELD_FIRST = 26;
const FIELD_LAST = 33;

const hasBit = (bytes: readonly number[], n: number): boolean => (((bytes[n >> 3] ?? 0) >> (n & 7)) & 1) === 1;

/** The stages a location id is, in stage order. */
const stagesAt = (locationId: string): number[] => [...SA_STAGES].filter(([, p]) => p.id === locationId).map(([s]) => s);

/** "A run wins C first": the grades in the order they're won. */
const GRADES_EASIEST_FIRST: readonly SaGrade[] = [...SA_GRADES].reverse();
/* "Clear the stage." as "clear the stage", inside a line of the AI's facts */
const asClause = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1).replace(/\.$/, '');
/* "Knuckles' next emblem", "Sonic's next emblem" */
const possessive = (name: string): string => (name.endsWith('s') ? `${name}'` : `${name}'s`);

/** The labels the cog's build made from the player's disc, by mission id: a stage mission's
 * title with its A target time (tools/targets.ts). Empty before a build. */
export type MissionLabelsHere = Readonly<Record<string, string>>;

function stageEmblemLine(c: SaStoryCharacter, stage: number, emblems: readonly number[], place: string, labels: MissionLabelsHere): string {
    const next = GRADES_EASIEST_FIRST.find(g => !hasBit(emblems, stageEmblem(c, stage, g)));
    const who = CHARACTER_NAMES[c];
    if (!next) return `${who} has all three of ${possessive(place)} emblems`;
    const line = `${possessive(who)} next emblem in ${place} is ${next}: ${asClause(gradeGoal(c, next))}`;
    /* the target is the disc's, so only the built title carries it */
    const titled = next === 'A' ? labels[stageMissionId(c, stage)] : undefined;
    return titled === undefined ? line : `${line} (Missions: ${titled})`;
}

function fieldEmblemLine(stage: number, emblems: readonly number[], place: string): string {
    const first = fieldEmblemNumber(stage, 0);
    const left = [...Array(FIELD_EMBLEM_PICKUPS).keys()].filter(i => !hasBit(emblems, first + i)).length;
    return `${left} of ${possessive(place)} ${FIELD_EMBLEM_PICKUPS} field emblems left (the Map's Field emblems show where)`;
}

/** The emblem lines for the AI, from the played save's bits: none while they aren't read. */
export function emblemFacts(state: GameState, place: string, labels: MissionLabelsHere = {}): string[] {
    const emblems = state.flagSets?.[EMBLEM_SET];
    if (emblems === undefined) return [];
    const count = state.counters?.['emblems'];
    const lines = count !== undefined ? [`${count} of ${EMBLEM_TOTAL} emblems`] : [];
    const stages = stagesAt(state.locationId);
    const field = stages.find(s => s >= FIELD_FIRST && s <= FIELD_LAST);
    if (field !== undefined) return [...lines, fieldEmblemLine(field, emblems, place)];
    const c = SA_STORY_CHARACTERS.find(id => id === state.variant);
    const stage = c ? stages.find(s => emblemStages(c).includes(s)) : undefined;
    if (c && stage !== undefined) lines.push(stageEmblemLine(c, stage, emblems, place, labels));
    return lines;
}
