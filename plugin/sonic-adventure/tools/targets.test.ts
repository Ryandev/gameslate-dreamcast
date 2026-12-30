import { applyMissionLabels, checkMissionLabels, MissionLabelsSchema } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { memoryOf } from '../../dreamcast/memory.js';
import { fakeDisc } from '../../dreamcast/fixtures/fake-disc.js';
import { fakeSaFiles } from '../fixtures/fake-lands.js';
import { saPack } from '../pack.js';
import { emblemStages, stageMissionId, stageStepId } from '../progress.js';
import { saExtractor, TARGETS_ASSET } from './assets.js';
import { SA_BOOT_ORIGIN } from './lands.js';
import { framesToClock, MISSION_TIME_ROWS, MISSION_TIME_STAGES, missionTargetLabels, readMissionTimes, SA_MISSION_TIMES } from './targets.js';

/* Made-up times, never the game's: each a character's row and stage apart, so a test tells which
 * cell was read. */
const madeUpFrames = (row: number, stage: number): number => (stage * 11 + row * 7 + 5) * 60;
const madeUpTable = (cell: (row: number, stage: number) => number = madeUpFrames): number[] =>
    MISSION_TIME_ROWS.flatMap(([c], row) => [...Array(MISSION_TIME_STAGES).keys()].map(stage => (emblemStages(c).includes(stage) ? cell(row, stage) : 0)));

function bootWith(table: readonly number[]) {
    const bytes = new Uint8Array(SA_MISSION_TIMES - SA_BOOT_ORIGIN + table.length * 4);
    const view = new DataView(bytes.buffer);
    table.forEach((v, i) => view.setInt32(SA_MISSION_TIMES - SA_BOOT_ORIGIN + i * 4, v, true));
    return memoryOf([{ name: '1ST_READ.BIN', origin: SA_BOOT_ORIGIN, data: bytes }]);
}

describe('mission target times', () => {
    it('SA-13: reads each timed character’s row at its stages with emblems, by the table’s order', () => {
        const times = readMissionTimes(bootWith(madeUpTable()));
        expect([...times.keys()]).toEqual(['sonic', 'knuckles', 'amy', 'e-102']);
        MISSION_TIME_ROWS.forEach(([c], row) => {
            expect([...(times.get(c)?.keys() ?? [])].sort((a, b) => a - b)).toEqual([...emblemStages(c)].sort((a, b) => a - b));
            for (const stage of emblemStages(c)) expect(times.get(c)?.get(stage)).toBe(madeUpFrames(row, stage));
        });
    });

    it('SA-13: refuses a table with no time where a character has emblems, or one where they have none', () => {
        const missing = madeUpTable((row, stage) => (row === 1 && stage === 4 ? 0 : madeUpFrames(row, stage)));
        expect(() => readMissionTimes(bootWith(missing))).toThrow('knuckles in stage 4 reads 0 frames');
        const negative = madeUpTable((row, stage) => (row === 0 && stage === 2 ? -60 : madeUpFrames(row, stage)));
        expect(() => readMissionTimes(bootWith(negative))).toThrow('sonic in stage 2 reads -60 frames');
        const extra = madeUpTable();
        extra[2 * MISSION_TIME_STAGES + 1] = 600;
        expect(() => readMissionTimes(bootWith(extra))).toThrow('amy in stage 1 reads 600 frames');
        expect(() => readMissionTimes(bootWith([]))).toThrow('no loaded file holds');
    });

    it('SA-13: says each time as the clock reads it, with hundredths only where it has them', () => {
        expect(framesToClock(0)).toBe('0:00');
        expect(framesToClock(59 * 60)).toBe('0:59');
        expect(framesToClock(61 * 60)).toBe('1:01');
        expect(framesToClock(10 * 3600 + 30)).toBe('10:00.50');
        expect(framesToClock(1)).toBe('0:00.01');
    });

    it('SA-13: words each timed stage mission’s A step with its target, as its comparison takes it', () => {
        const labels = missionTargetLabels(readMissionTimes(bootWith(madeUpTable())));
        expect(labels[stageStepId('sonic', 1, 'A')]).toBe('A: Clear it in under 0:16.');
        expect(labels[stageStepId('knuckles', 4, 'A')]).toBe('A: Clear it in 0:56 or less.');
        expect(labels[stageStepId('amy', 12, 'A')]).toBe('A: Clear it in 2:31 or less.');
        expect(labels[stageStepId('e-102', 10, 'A')]).toBe('A: Clear it with more than 2:16 left.');
        const half = missionTargetLabels(readMissionTimes(bootWith(madeUpTable((row, stage) => madeUpFrames(row, stage) + (row === 0 && stage === 1 ? 30 : 0)))));
        expect(half[stageStepId('sonic', 1, 'A')]).toBe('A: Clear it in under 0:16.50.');
        /* the A steps only: no title, no C or B step; and Tails races and Big fishes for A: no time */
        const expected = MISSION_TIME_ROWS.flatMap(([c]) => emblemStages(c).map(stage => stageStepId(c, stage, 'A')));
        expect(Object.keys(labels).sort()).toEqual(expected.sort());
        expect(MissionLabelsSchema.parse(labels)).toEqual(labels);
        expect(() => checkMissionLabels(saPack.catalogue, labels)).not.toThrow();
    });

    it('SA-13: on Missions the A step says the time and the mission keeps the stage’s name', () => {
        const labelled = applyMissionLabels(saPack.catalogue, missionTargetLabels(readMissionTimes(bootWith(madeUpTable()))));
        const mission = labelled.missions.find(m => m.id === stageMissionId('sonic', 1));
        expect(mission?.title).toBe('Emerald Coast');
        expect(mission?.steps?.map(s => s.label)).toEqual(['C: Clear the stage.', 'B: Clear it with 50 rings or more.', 'A: Clear it in under 0:16.']);
        const before = saPack.catalogue.missions.find(m => m.id === stageMissionId('sonic', 1));
        expect(before?.steps?.at(-1)?.label).toBe("A: Clear it inside the stage's target time.");
    });

    it('SA-13: the cog’s build offers the targets and builds them as a labels output from the disc', () => {
        const inputs = fakeDisc({ files: fakeSaFiles(new Map(), [], madeUpTable()) });
        expect(saExtractor().listAssets(inputs, 'folder').assets).toContainEqual({ id: TARGETS_ASSET, label: 'Missions: A target times' });
        const outputs = saExtractor().buildAsset(TARGETS_ASSET, inputs);
        expect(outputs).toEqual([{ kind: 'labels', id: TARGETS_ASSET, missions: missionTargetLabels(readMissionTimes(bootWith(madeUpTable()))) }]);
        expect(() => saExtractor().buildAsset(TARGETS_ASSET, fakeDisc({ files: fakeSaFiles(new Map()) }))).toThrow('sonic in stage 1 reads 0 frames');
    });
});
