import { guard, type MissionLabels } from '@mabelguide/sdk';
import type { Memory } from '../../dreamcast/memory.js';
import { emblemStages, gradeStepText, stageStepId, type SaStoryCharacter } from '../progress.js';

/*
 * Each stage's A target time, read from the player's own disc on their PC: the game's table, never
 * committed (data-licensing.md: gameplay values from a table are local tier). From
 * reshaped/sonic-adventure at 34f90f76 (facts only): src/hud/hud.c's `mission_times`, an
 * `int[TIMES_ROWS][STAGE_SHELTER + 1]` of frames (its TIME macro: minutes * 3600 + seconds * 60),
 * one row per character with a time (enum times_row: Sonic, Knuckles, Amy, E-102), 0 where the
 * character has no A time; at 0x8c1bf660 in the US build's symbols.txt, in 1ST_READ.BIN (the
 * disc's copy matched the RAM dumps of three runs, 2026-12-21). mission_check_action's US branch
 * says how each compares: Sonic under it, Knuckles and Amy at most it, E-102 (whose clock counts
 * down, hud.h) with more than it left. Tails races and Big fishes for A: no time.
 */

export const SA_MISSION_TIMES = 0x8c1bf660;
/** STAGE_SHELTER + 1 (stage.h): the table's columns, stages 0 to 12. */
export const MISSION_TIME_STAGES = 13;
const INT_BYTES = 4;
const FRAMES_PER_SECOND = 60;
const SECONDS_PER_MINUTE = 60;
const HUNDREDTHS = 100;

/** The characters with a row, in the table's order, and how their A compares with it. */
export const MISSION_TIME_ROWS = [
    ['sonic', 'under'],
    ['knuckles', 'at most'],
    ['amy', 'at most'],
    ['e-102', 'left'],
] as const satisfies ReadonlyArray<readonly [SaStoryCharacter, string]>;
type TimedCharacter = (typeof MISSION_TIME_ROWS)[number][0];

/** A character's A target time in frames, by stage, for the stages with their emblems. */
export type MissionTimes = ReadonlyMap<TimedCharacter, ReadonlyMap<number, number>>;

/** The table from the disc's boot file. A row that gives no time for a stage the character has
 * emblems in, or one for a stage they haven't, is a misread table (a wrong address or build), and
 * throws. */
export function readMissionTimes(mem: Memory): MissionTimes {
    return new Map(
        MISSION_TIME_ROWS.map(([c], row) => {
            const stages = new Set(emblemStages(c));
            const times = new Map<number, number>();
            for (let stage = 0; stage < MISSION_TIME_STAGES; stage++) {
                const frames = mem.s32(SA_MISSION_TIMES + (row * MISSION_TIME_STAGES + stage) * INT_BYTES);
                const has = stages.has(stage);
                guard(has ? frames > 0 : frames === 0, () => `mission_times: ${c} in stage ${stage} reads ${frames} frames, where ${has ? 'a time' : '0'} was expected`);
                if (has) times.set(stage, frames);
            }
            return [c, times] as const;
        }),
    );
}

/** Frames as the HUD's clock reads them: "1:05", with hundredths where they aren't whole
 * seconds ("1:05.50"). */
export function framesToClock(frames: number): string {
    const seconds = Math.floor(frames / FRAMES_PER_SECOND);
    const rest = frames % FRAMES_PER_SECOND;
    const mm = Math.floor(seconds / SECONDS_PER_MINUTE);
    const ss = String(seconds % SECONDS_PER_MINUTE).padStart(2, '0');
    const cc = rest === 0 ? '' : `.${String(Math.floor((rest * HUNDREDTHS) / FRAMES_PER_SECOND)).padStart(2, '0')}`;
    return `${mm}:${ss}${cc}`;
}

const TARGET_GOALS: Readonly<Record<TimedCharacter, (clock: string) => string>> = {
    sonic: clock => `Clear it in under ${clock}.`,
    knuckles: clock => `Clear it in ${clock} or less.`,
    amy: clock => `Clear it in ${clock} or less.`,
    'e-102': clock => `Clear it with more than ${clock} left.`,
};

/** The A goal with its target: "Clear it in under 1:05.", "Clear it in 1:05 or less.",
 * "Clear it with more than 1:05 left." (the time made up here). */
export const targetGoal = (c: TimedCharacter, frames: number): string => TARGET_GOALS[c](framesToClock(frames));

/** Each timed stage mission's A step with its target, by step id (sdk 0.24.0, MISSIONS-29):
 * "A: Clear it in under 1:05.", where the step says "the stage's target time" before a build.
 * The mission keeps the stage's name as its title. */
export function missionTargetLabels(times: MissionTimes): MissionLabels {
    const labels: Record<string, string> = {};
    for (const [c, stages] of times) {
        for (const [stage, frames] of stages) labels[stageStepId(c, stage, 'A')] = gradeStepText('A', targetGoal(c, frames));
    }
    return labels;
}
