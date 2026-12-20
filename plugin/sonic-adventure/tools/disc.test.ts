import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { memoryOf, type Memory } from '../../dreamcast/memory.js';
import { decompressPrs } from '../../dreamcast/prs.js';
import { SA_LAND_ACTS, SA_STAGE_ACTS } from '../rooms.js';
import { buildPlaceMap, mapPlaces } from './assets.js';
import { landTableOf, readLand, SA_BOOT_ORIGIN, SA_LAND_MODULES, SA_STAGE_COUNT } from './lands.js';

/* On the player's own disc's files (SONIC_ADVENTURE_FILES, .env.local.example): skipped
 * otherwise. Expectations come from the disc at test time, none written here. */
const FOLDER = process.env.SONIC_ADVENTURE_FILES;
const BUILD_ALL_MS = 120_000;

function stageMemory(folder: string, stage: number): Memory {
    const boot = { name: '1ST_READ.BIN', origin: SA_BOOT_ORIGIN, data: fs.readFileSync(path.join(folder, '1ST_READ.BIN')) };
    const module = SA_LAND_MODULES.get(stage);
    if (!module) return memoryOf([boot]);
    const file = path.join(folder, module.file.replace('/', '_'));
    return memoryOf([boot, { name: module.file, origin: module.origin, data: decompressPrs(fs.readFileSync(file)) }]);
}

describe.runIf(FOLDER)("Sonic Adventure's own disc", () => {
    const folder = FOLDER ?? '';

    it('SA-05: has land for exactly the acts the pack maps, each readable', () => {
        const withLand = new Map<number, number>();
        for (let stage = 0; stage < SA_STAGE_COUNT; stage++) {
            const mem = stageMemory(folder, stage);
            for (let act = 0; act < SA_STAGE_ACTS; act++) {
                const table = landTableOf(mem, stage, act);
                if (table === undefined) continue;
                /* world_lands names Sky Chase's land, the sky: no ground, so no map */
                if (!SA_LAND_MODULES.has(stage)) continue;
                expect(readLand(mem, table).length, `stage ${stage} act ${act}`).toBeGreaterThan(0);
                withLand.set(stage, act + 1);
            }
        }
        expect(withLand).toEqual(SA_LAND_ACTS);
    });

    /* not a budget: room for a loaded machine to draw 85 acts */
    it('SA-05: draws every place with land', { timeout: BUILD_ALL_MS }, () => {
        for (const { place, stages } of mapPlaces()) {
            const outputs = buildPlaceMap(stage => stageMemory(folder, stage), place, stages);
            const rooms = outputs.flatMap(o => (o.kind === 'location' ? (o.location.map?.layers ?? []).flatMap(l => l.rooms ?? []) : []));
            const expected = stages.flatMap(s => [...Array(SA_LAND_ACTS.get(s) ?? 0).keys()].map(a => s * SA_STAGE_ACTS + a));
            expect(rooms.sort((a, b) => a - b), place.name).toEqual(expected.sort((a, b) => a - b));
        }
    });
});
