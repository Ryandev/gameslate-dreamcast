import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { memoryOf, type Memory } from '../../dreamcast/memory.js';
import { decompressPrs } from '../../dreamcast/prs.js';
import { SA_LAND_ACTS, SA_STAGE_ACTS } from '../rooms.js';
import type { MapLandmark } from '@gameslate/sdk';
import { SA_CHARACTERS } from '../source.js';
import { buildPlaceMap, mapPlaces } from './assets.js';
import type { SetFiles } from './pins.js';
import { eventFlag, SA_UPGRADES } from '../pins.js';
import { SA_ENEMIES } from '../enemies.js';
import { enemyStages } from './bestiary.js';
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

/** The disc's files as the folder holds them, `SONICADV/X.BIN` saved as `SONICADV_X.BIN`. */
function folderFiles(folder: string): SetFiles {
    const at = (p: string) => path.join(folder, p.replace('/', '_'));
    return { has: p => fs.existsSync(at(p)), read: p => new Uint8Array(fs.readFileSync(at(p))) };
}

function allPins(folder: string): MapLandmark[] {
    return mapPlaces().flatMap(({ place, stages }) =>
        buildPlaceMap(stage => stageMemory(folder, stage), folderFiles(folder), place, stages).flatMap(o =>
            o.kind === 'location' ? (o.location.map?.layers ?? []).flatMap(l => l.landmarks ?? []) : [],
        ),
    );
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
            const outputs = buildPlaceMap(stage => stageMemory(folder, stage), folderFiles(folder), place, stages);
            const rooms = outputs.flatMap(o => (o.kind === 'location' ? (o.location.map?.layers ?? []).flatMap(l => l.rooms ?? []) : []));
            const expected = stages.flatMap(s => [...Array(SA_LAND_ACTS.get(s) ?? 0).keys()].map(a => s * SA_STAGE_ACTS + a));
            expect(rooms.sort((a, b) => a - b), place.name).toEqual(expected.sort((a, b) => a - b));
        }
    });

    /* not a budget: room for a loaded machine to read every act's set files */
    it('SA-07: pins each field emblem, by the save bit emblem_step reads, and hides some pins by character', { timeout: BUILD_ALL_MS }, () => {
        /* each layer's calibration points share their ids (maps.ts); the pins are the rest */
        const pins = allPins(folder).filter(p => p.category !== undefined);
        expect(pins.length).toBeGreaterThan(0);
        const emblemBits = pins.filter(p => p.category === 'emblems').map(p => JSON.stringify(p.collectedBy));
        /* emblem.c: EMBLEM_STATION_SQUARE (118) to EMBLEM_MYSTIC_RUINS + 3 (129) */
        const fieldBits = [...Array(12).keys()].map(i => {
            const n = 118 + i;
            return JSON.stringify({ bit: { set: 'emblems', index: n >> 3, mask: 1 << (n & 7) } });
        });
        expect(new Set(emblemBits)).toEqual(new Set(fieldBits));
        /* every upgrade the disc places shows as itself: level_item_pick swaps none */
        const upgrades = pins.filter(p => p.category === 'upgrades' && p.label !== 'Lure');
        expect(upgrades.length).toBeGreaterThan(0);
        for (const p of upgrades) {
            const u = SA_UPGRADES.find(x => x.name === p.label);
            expect(p.collectedBy, p.id).toEqual(u && eventFlag(u.flag));
        }
        const variants = new Set<string>(SA_CHARACTERS);
        for (const pin of pins) {
            for (const v of JSON.stringify(pin.hiddenWhen ?? {}).matchAll(/"variant":"([^"]+)"/g)) expect(variants.has(v[1] ?? ''), pin.id).toBe(true);
            expect(pin.world.every(Number.isFinite), pin.id).toBe(true);
        }
        expect(new Set(pins.map(p => p.id)).size).toBe(pins.length);
        expect(pins.some(p => p.category === 'item-boxes' && p.hiddenWhen !== undefined)).toBe(true);
    });

    it('SA-09: finds every enemy in the table placed somewhere on the disc, each by a step its stage lists', () => {
        const met = enemyStages(stage => stageMemory(folder, stage), folderFiles(folder), SA_LAND_ACTS);
        expect([...met.keys()].map(e => e.name).sort()).toEqual(SA_ENEMIES.map(e => e.name).sort());
        for (const enemy of SA_ENEMIES) {
            for (const s of enemy.steps) {
                /* a module's step is met only in its own stage */
                if (s.stage !== undefined) expect(met.get(enemy), enemy.name).toContain(s.stage);
            }
        }
    });
});
