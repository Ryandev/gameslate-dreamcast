import { FakeRam, prsLiterals } from '../../dreamcast/fixtures/fake-ninja.js';
import { SA_STAGE_ACTS } from '../rooms.js';
import { SA_BOOT_ORIGIN, SA_LAND_MODULES, SA_STAGE_COUNT, SA_SURFACE, SA_WORLD_LANDS } from '../tools/lands.js';
import { SA_BRIDGE, SA_GROUND_KINDS } from '../tools/placed.js';
import { SA_OBJECT_LISTS } from '../tools/sets.js';
import { SA_MISSION_TIMES } from '../tools/targets.js';
import { fakeSetFile, type FakeEntry } from './fake-sets.js';

/* Hand-made Sonic Adventure land: 1ST_READ.BIN with world_lands, and the stage modules holding
 * land tables of flat square floors. No game data. */

/** A square floor: centre, side, height, and its entry's flags (solid unless it says). */
export interface FakeFloor {
    x: number;
    z: number;
    size: number;
    y: number;
    flags?: number;
}

/** An act's land: its floors, or the number of an earlier act of the stage whose table it shares,
 * or an earlier stage's act (Station Square's three numbers share their tables). */
export type FakeAct = FakeFloor[] | number | { stage: number; act: number };

const OBJECT_LISTS_END = SA_OBJECT_LISTS + SA_STAGE_COUNT * SA_STAGE_ACTS * 4;

/** What an act places: its object list's steps, and each set file by its name on the disc. */
export interface FakePlacement {
    stage: number;
    act: number;
    steps: readonly number[];
    files: Readonly<Record<string, readonly FakeEntry[]>>;
}

function landTable(ram: FakeRam, floors: readonly FakeFloor[]): number {
    const entries = ram.alloc(floors.length * 36);
    floors.forEach((f, i) => {
        ram.u32(entries + i * 36 + 24, ram.object({ model: ram.floor(f.x, f.z, f.size, f.y) }));
        ram.u32(entries + i * 36 + 32, f.flags ?? (SA_SURFACE.solid | SA_SURFACE.drawn));
    });
    const table = ram.alloc(36);
    ram.s16(table, floors.length);
    ram.u32(table + 12, entries);
    return table;
}

/** An object at the address the code knows it by, its model a flat square floor. */
export function objectAt(ram: FakeRam, address: number, size: number): void {
    ram.skipTo(address);
    const object = ram.object({});
    ram.u32(object + 4, ram.floor(0, 0, size, 0));
}

/** Emerald Coast's bridge, as its code holds it: made-up numbers, three planks. */
export const FAKE_BRIDGE = { x: 1000, z: 300, length: 100, firstPlank: 30, plankStep: 20, endSize: 40, plankSize: 20 } as const;
export function layBridge(ram: FakeRam): void {
    for (const k of ['x', 'z', 'length', 'firstPlank', 'plankStep'] as const) {
        ram.skipTo(SA_BRIDGE[k]);
        ram.f32(ram.alloc(4), FAKE_BRIDGE[k]);
    }
    objectAt(ram, SA_BRIDGE.end, FAKE_BRIDGE.endSize);
    objectAt(ram, SA_BRIDGE.plank, FAKE_BRIDGE.plankSize);
}
/* Emerald Coast's module, big enough to hold the bridge's objects and the pier's */
const BEACH_BYTES = 0x180000;
/** the side of Emerald Coast's hand-made pier section */
export const FAKE_PIER_SIZE = 60;

/** The disc's files for these stages' acts, and `mission_times` as the test gives it, its ints in
 * the table's order (made-up values; all 0 when it gives none). */
export function fakeSaFiles(
    stages: ReadonlyMap<number, readonly FakeAct[]>,
    placements: readonly FakePlacement[] = [],
    missionTimes: readonly number[] = [],
): Record<string, Uint8Array> {
    const boot = new FakeRam(SA_BOOT_ORIGIN, OBJECT_LISTS_END - SA_BOOT_ORIGIN);
    boot.alloc(OBJECT_LISTS_END - SA_BOOT_ORIGIN);
    missionTimes.forEach((frames, i) => boot.s32(SA_MISSION_TIMES + i * 4, frames));
    const modules = new Map<string, FakeRam>();
    const placed = new Map<string, number>();
    for (const [stage, acts] of stages) {
        const module = SA_LAND_MODULES.get(stage);
        if (!module) throw new Error(`stage ${stage} has no module`);
        const ram = modules.get(module.file) ?? new FakeRam(0x80000000 | module.origin, stage === SA_BRIDGE.stage ? BEACH_BYTES : undefined);
        modules.set(module.file, ram);
        acts.forEach((act, i) => {
            const shared = typeof act === 'number' ? { stage, act } : Array.isArray(act) ? undefined : act;
            const table = shared ? placed.get(`${shared.stage}-${shared.act}`) : Array.isArray(act) ? landTable(ram, act) : undefined;
            if (table === undefined) throw new Error(`stage ${stage} act ${i} shares a table not made yet`);
            placed.set(`${stage}-${i}`, table);
            boot.u32(SA_WORLD_LANDS + (stage * SA_STAGE_ACTS + i) * 4, table);
        });
    }
    const setFiles: Record<string, Uint8Array> = {};
    for (const { stage, act, steps, files } of placements) {
        const module = SA_LAND_MODULES.get(stage);
        const ram = module && modules.get(module.file);
        if (!ram) throw new Error(`stage ${stage} places objects but has no land made`);
        const kinds = ram.alloc(steps.length * 20);
        steps.forEach((step, k) => ram.u32(kinds + k * 20 + 12, step));
        const list = ram.alloc(8);
        ram.s16(list, steps.length);
        ram.u32(list + 4, kinds);
        boot.u32(SA_OBJECT_LISTS + (stage * SA_STAGE_ACTS + act) * 4, list);
        for (const [name, entries] of Object.entries(files)) setFiles[name] = fakeSetFile(entries);
    }
    const beach = stages.has(SA_BRIDGE.stage) ? modules.get(SA_LAND_MODULES.get(SA_BRIDGE.stage)?.file ?? '') : undefined;
    const pier = SA_GROUND_KINDS.find(k => k.stage === SA_BRIDGE.stage);
    if (beach && pier) {
        layBridge(beach);
        objectAt(beach, pier.object, FAKE_PIER_SIZE);
    }
    return {
        ...setFiles,
        '1ST_READ.BIN': boot.data,
        ...Object.fromEntries([...modules].map(([file, ram]) => [file, prsLiterals(ram.data)])),
    };
}
