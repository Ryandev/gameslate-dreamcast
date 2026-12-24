import { describe, expect, it } from 'vitest';
import { FakeRam, MESH } from '../../dreamcast/fixtures/fake-ninja.js';
import { memoryOf, type Loaded, type Memory } from '../../dreamcast/memory.js';
import type { Triangle } from '../../dreamcast/ninja.js';
import { FAKE_BRIDGE, layBridge, objectAt } from '../fixtures/fake-lands.js';
import { fakeSetFile, type FakeEntry } from '../fixtures/fake-sets.js';
import { SA_STAGE_ACTS } from '../rooms.js';
import { SA_SURFACE } from './lands.js';
import {
    placedGround,
    SA_BANJI,
    SA_BREAK_FLOOR,
    SA_BRIDGE,
    SA_CARRIER_BRIDGE,
    SA_CITY_ELEVATORS,
    SA_CONVEYOR,
    SA_EGG_ELEVATOR,
    SA_EGG_LIFT,
    SA_FIELD_GROUND,
    SA_GEAR_5,
    SA_GROUND_KINDS,
    SA_ICE_CAP_JOINED,
    SA_RUBBLE,
    SA_SHELTER_BRIDGE,
    SA_SHELTER_ELEVATOR,
    SA_SPIN_TUBES,
} from './placed.js';
import { SA_OBJECT_LISTS, setFileName } from './sets.js';

const QUARTER = 0x4000;
const SIZE = 10;
const OTHER_STEP = 0x8c123456;
const FINAL_EGG = 10;
const HOT_SHELTER = 12;
/* a character who plays the stage: Hot Shelter isn't Sonic's */
const playerOf = (stage: number) => (stage === HOT_SHELTER ? 'E' : 'S');

/* An act's object list, apart from its module: the steps its kinds have */
function listOf(stage: number, act: number, steps: readonly number[]): Loaded[] {
    const LIST = 0x8c400000;
    const table = new FakeRam(SA_OBJECT_LISTS + (stage * SA_STAGE_ACTS + act) * 4);
    table.u32(table.alloc(4), LIST);
    const list = new FakeRam(LIST);
    const head = list.alloc(8);
    const kinds = list.alloc(steps.length * 20);
    list.s16(head, steps.length);
    list.u32(head + 4, kinds);
    steps.forEach((s, k) => list.u32(kinds + k * 20 + 12, s));
    return [
        { name: 'table', origin: table.origin, data: table.data },
        { name: 'list', origin: LIST, data: list.data },
    ];
}
const filesOf = (byName: Readonly<Record<string, readonly FakeEntry[]>>) => ({
    has: (p: string) => p in byName,
    read: (p: string) => fakeSetFile(byName[p] ?? []),
});
const box = (ts: readonly Triangle[]) => {
    const range = (k: 'x' | 'y' | 'z') => {
        const vs = ts.flat().map(p => Math.round(p[k] * 100) / 100 + 0);
        return [Math.min(...vs), Math.max(...vs)];
    };
    return { x: range('x'), y: range('y'), z: range('z') };
};

describe('placedGround', () => {
    /* an act of the kind's stage with no bridge */
    const act = (stage: number) => (stage === SA_BRIDGE.stage ? 1 : 0);
    const nameOf = (stage: number, suffix: string) => setFileName(stage, act(stage), suffix) ?? '';
    function memWith(kind: (typeof SA_GROUND_KINDS)[number]): Memory {
        const ram = new FakeRam(kind.object);
        objectAt(ram, kind.object, SIZE);
        return memoryOf([{ name: 'module', origin: kind.object, data: ram.data }, ...listOf(kind.stage, act(kind.stage), [OTHER_STEP, kind.step])]);
    }

    it.each(SA_GROUND_KINDS.map(k => [`0x${k.step.toString(16)}`, k] as const))('SA-05: stands the object of step %s on its entry, solid', (_, kind) => {
        const files = filesOf({ [nameOf(kind.stage, playerOf(kind.stage))]: [{ kind: 0, pos: [900, 900, 900] }, { kind: 1, pos: [100, 20, 300], ang: [0, 0, 0] }] });
        const land = placedGround(memWith(kind), kind.stage, act(kind.stage), files);
        /* drawn too: an open act's shaded map draws the walls the game shows (SA-23) */
        expect(land.map(p => p.flags)).toEqual([SA_SURFACE.solid | SA_SURFACE.drawn]);
        expect(box(land.flatMap(p => p.triangles))).toEqual({ x: [95, 105], y: [20, 20], z: [295, 305] });
    });

    it.each(SA_GROUND_KINDS.map(k => [`0x${k.step.toString(16)}`, k.turn, k] as const))('SA-05: turns the object of step %s as its task does (%s)', (_, turn, kind) => {
        const at = (ang: [number, number, number]) =>
            box(placedGround(memWith(kind), kind.stage, act(kind.stage), filesOf({ [nameOf(kind.stage, playerOf(kind.stage))]: [{ kind: 1, pos: [0, 0, 0], ang }] })).flatMap(p => p.triangles));
        /* a turn of an eighth widens a square, whichever axis is level */
        expect(at([0, QUARTER / 2, 0]).x).toEqual(turn === 'none' || turn === 'xz' ? [-5, 5] : [-7.07, 7.07]);
        /* tipped a quarter over, the floor stands on edge; a y-only object doesn't tip */
        const tipped = turn === 'xyz' || turn === 'xz' ? [-5, 5] : [0, 0];
        expect([at([QUARTER, 0, 0]).y, at([0, 0, QUARTER]).y]).toEqual([tipped, tipped]);
    });

    it('SA-05: turns each object as its task does: about y alone, about all three, or not at all', () => {
        /* by step, from the tasks' sources (pier.c, connect_0.c and its kin, building.c; road.c,
         * sky_deck.c's sky_deck_model_world; rane.c; stg10's and stg12's floating_island.c,
         * turntable.c, handle_lift.c, box_hole.c and gear_1.c, gear_4.c and gear_6.c; object_tasks.c's
         * model_start_world, jump.c, stg03's and stg04's platforms, propeller.c, raft.c; stg07's rraf.c, damage_box.c and
         * footholds.c; stg09's gear.c and gold.c; adv00/twinkle_elevator.c), apart from the table */
        const yOnly = [0x0c903240, 0x0c912e80, 0x0c914dc0, 0x0c9159e0, 0x0c916bc0, 0x0c917a40, 0x0c918a60, 0x0c919a80, 0x0c91bd9c, 0x0c91bda6, 0x0c91be00, 0x0c910640, 0x0c9131a0, 0x0c908480, 0x0c909940, 0x0c909d76, 0x0c90d8c0, 0x0c90b000, 0x0c9130a0];
        const allThree = [0x0c901f50, 0x0c901f56, 0x0c901f5c, 0x0c901ffc, 0x0c901fc6, 0x0c901fcc, 0x0c901fd2, 0x0c902038, 0x0c901fe4, 0x0c91c970, 0x0c91c97a, 0x0c91c984, 0x0c91c98e, 0x0c900840, 0x0c90084a, 0x0c900854, 0x0c9012e0, 0x0c908a08, 0x0c9096b6, 0x0c9050e0, 0x0c906de2, 0x0c909c36, 0x0c908410, 0x0c9001c4, 0x0c9001c8, 0x0c9001cc, 0x0c9001d0, 0x0c901c60];
        const none = [0x0c90c952, 0x0c90c9a4, 0x0c90ca20, 0x0c90ca72, 0x0c90cac4, 0x0c90cb48, 0x0c90cb9a, 0x0c90cbec, 0x0c910a20, 0x0c907640, 0x0c9035e0, 0x0c9040e0, 0x0c904840, 0x0c904ab2, 0x0c904e4a];
        const steps = (turn: string) => SA_GROUND_KINDS.filter(k => k.turn === turn).map(k => k.step).sort();
        expect(steps('y')).toEqual(yOnly.sort());
        expect(steps('xyz')).toEqual(allThree.sort());
        expect(steps('none')).toEqual(none.sort());
        expect(steps('xz')).toEqual([0x0c9035c0, 0x0c9058ec]);
    });

    it("SA-05: draws every character's, and one several characters' files place once", () => {
        const kind = SA_GROUND_KINDS.find(k => k.stage === SA_BRIDGE.stage);
        if (!kind) throw new Error('no pier');
        const shared: FakeEntry = { kind: 1, pos: [0, 0, 0], ang: [0, 0, 0] };
        const files = filesOf({ [nameOf(1, 'S')]: [shared], [nameOf(1, 'M')]: [shared, { kind: 1, pos: [50, 0, 0], ang: [0, 0, 0] }] });
        const triangles = placedGround(memWith(kind), 1, 1, files).flatMap(p => p.triangles);
        expect(triangles).toHaveLength(4);
        expect(box(triangles).x).toEqual([-5, 55]);
    });

    it('SA-05: adds nothing to an act whose objects it knows no ground of, and reads nothing there', () => {
        expect(placedGround(memoryOf([]), 38, 0, filesOf({ [nameOf(38, 'S')]: [{ kind: 0, pos: [0, 0, 0] }] }))).toEqual([]);
    });
});

describe('objects posed by more than their entry', () => {
    /* the stage's module, its pieces written lowest address first, and one entry of the step */
    const land = (o: { stage: number; act?: number; step: number; write: (ram: FakeRam) => void; entry?: Partial<FakeEntry>; more?: Partial<FakeEntry>; who?: string }) => {
        const act = o.act ?? 0;
        const ram = new FakeRam(0x0c900000, 0x300000);
        o.write(ram);
        const mem = memoryOf([{ name: 'module', origin: ram.origin, data: ram.data }, ...listOf(o.stage, act, [OTHER_STEP, o.step])]);
        const name = setFileName(o.stage, act, o.who ?? playerOf(o.stage)) ?? '';
        const entry: FakeEntry = { kind: 1, pos: [100, 20, 300], ang: [0, 0, 0], ...o.entry };
        return placedGround(mem, o.stage, act, filesOf({ [name]: o.more ? [entry, { ...entry, ...o.more }] : [entry] })).flatMap(p => p.triangles);
    };
    /* an object with its floor off its centre, so how it's turned shows */
    const offCentre = (ram: FakeRam, address: number, size: number) => {
        ram.skipTo(address);
        const object = ram.object({});
        ram.u32(object + 4, ram.floor(20, 0, size, 0));
    };
    const floats = (ram: FakeRam, at: number, values: readonly number[]) => {
        ram.skipTo(at);
        const a = ram.alloc(values.length * 4);
        values.forEach((v, i) => ram.f32(a + i * 4, v));
    };

    it.each([
        [0, 2.5],
        [0.8, 4],
        [9, 10],
    ])("SA-05: stretches Final Egg's conveyor belt along z by its scale %f, held to a half and to double", (scale, half) => {
        const belt = (ang: [number, number, number]) =>
            box(land({ stage: FINAL_EGG, step: SA_CONVEYOR.step, write: ram => objectAt(ram, SA_CONVEYOR.top, SIZE), entry: { scl: [7, 7, scale], ang } }));
        expect(belt([0, 0, 0])).toEqual({ x: [95, 105], y: [20, 20], z: [300 - half, 300 + half] });
        /* turned about y after the stretch, and not tipped */
        expect(belt([21, QUARTER, 0])).toEqual({ x: [100 - half, 100 + half], y: [20, 20], z: [295, 305] });
    });

    it('SA-05: draws a piece placed twice once, and both where the kind, the turn or the scale differs', () => {
        const belts = (more: Partial<FakeEntry>) =>
            land({ stage: FINAL_EGG, step: SA_CONVEYOR.step, write: ram => objectAt(ram, SA_CONVEYOR.top, SIZE), entry: { scl: [0, 0, 0.5] }, more });
        expect(belts({})).toHaveLength(2);
        expect(box(belts({ scl: [0, 0, 2] })).z).toEqual([290, 310]);
        expect(belts({ ang: [0, QUARTER, 0] })).toHaveLength(4);
        /* another kind first in the same place doesn't stand in for it */
        const after = land({ stage: FINAL_EGG, step: SA_CONVEYOR.step, write: ram => objectAt(ram, SA_CONVEYOR.top, SIZE), entry: { kind: 0 }, more: { kind: 1 } });
        expect(after).toHaveLength(2);
    });

    it.each([0, 1, 2])("SA-05: stands Final Egg's lift at the top of act %i's shaft, by its own offset, not at its entry", act => {
        const tops = [1000, 10, 2000, 3000, 30, 4000, 5000, 50, 6000];
        const triangles = land({
            stage: FINAL_EGG,
            act,
            step: SA_EGG_ELEVATOR.step,
            write: ram => {
                floats(ram, SA_EGG_ELEVATOR.tops, tops);
                ram.skipTo(SA_EGG_ELEVATOR.car);
                const car = ram.object({ pos: { x: 1, y: 2, z: 3 } });
                /* off its centre, so half a turn shows */
                ram.u32(car + 4, ram.floor(20, 0, SIZE, 0));
            },
            entry: { ang: [QUARTER, QUARTER / 2, QUARTER] },
        });
        const [x = 0, y = 0, z = 0] = tops.slice(act * 3);
        expect(box(triangles)).toEqual({ x: [x + 1 - 25, x + 1 - 15], y: [y + 2, y + 2], z: [z + 3 - 5, z + 3 + 5] });
    });

    it("SA-05: turns Final Egg's falling lift by the code's own angle, whatever its entry says", () => {
        const b = box(
            land({
                stage: FINAL_EGG,
                step: SA_EGG_LIFT.step,
                write: ram => offCentre(ram, SA_EGG_LIFT.floor, SIZE),
                entry: { ang: [QUARTER, QUARTER / 2, QUARTER] },
            }),
        );
        /* elevator2.c's FACING, apart from the table */
        const turn = (-35899 * 2 * Math.PI) / 0x10000;
        const [x, z] = [100 + 20 * Math.cos(turn), 300 - 20 * Math.sin(turn)];
        expect((b.x[0]! + b.x[1]!) / 2).toBeCloseTo(x, 1);
        expect((b.z[0]! + b.z[1]!) / 2).toBeCloseTo(z, 1);
        expect(b.y).toEqual([20, 20]);
    });

    it.each(SA_SPIN_TUBES)("SA-05: lays the lining of Final Egg's tube of step %i, turned about all three", (step, lining) => {
        const at = (ang: [number, number, number]) =>
            box(
                land({
                    stage: FINAL_EGG,
                    step,
                    /* a model, not an object: its points and meshset come after it */
                    write: ram => {
                        const scratch = new FakeRam(lining, 0x400);
                        const model = scratch.floor(0, 0, SIZE, 0);
                        ram.skipTo(lining - (model - lining));
                        const placed = ram.floor(0, 0, SIZE, 0);
                        expect(placed).toBe(lining);
                    },
                    entry: { ang },
                }),
            );
        expect(at([0, 0, 0])).toEqual({ x: [95, 105], y: [20, 20], z: [295, 305] });
        expect([at([QUARTER, 0, 0]).y, at([0, 0, QUARTER]).y, at([0, QUARTER / 2, 0]).x]).toEqual([
            [15, 25],
            [15, 25],
            [92.93, 107.07],
        ]);
    });

    it.each([
        [7.5, 40],
        [-7.5, 40],
        [6.5, 10],
        [0, 10],
    ])("SA-05: lays Hot Shelter's breaking floor of scale %f by whether it's even, level", (scale, size) => {
        const write = (ram: FakeRam) => {
            objectAt(ram, SA_BREAK_FLOOR.objects[1], 40);
            objectAt(ram, SA_BREAK_FLOOR.objects[0], 10);
        };
        const b = box(land({ stage: HOT_SHELTER, step: SA_BREAK_FLOOR.step, write, entry: { scl: [scale, 0, 0], ang: [QUARTER, QUARTER / 2, QUARTER] } }));
        expect(b).toEqual({ x: [100 - size / 2, 100 + size / 2], y: [20, 20], z: [300 - size / 2, 300 + size / 2] });
    });

    it("SA-05: stands Hot Shelter's fifth gear half as large again across and up, not deeper, level", () => {
        /* a slope, so its height shows */
        const write = (ram: FakeRam) => {
            ram.skipTo(SA_GEAR_5.gear);
            const gear = ram.object({});
            const points = [
                { x: -4, y: 0, z: -2 },
                { x: 4, y: 0, z: -2 },
                { x: 0, y: 6, z: 2 },
            ];
            ram.u32(gear + 4, ram.model(points, [{ kind: MESH.tri, polys: [[0, 1, 2]] }]));
        };
        const b = box(land({ stage: HOT_SHELTER, step: SA_GEAR_5.step, write, entry: { ang: [0, QUARTER, 0], scl: [9, 9, 9] } }));
        expect(b).toEqual({ x: [94, 106], y: [20, 29], z: [298, 302] });
    });

    it("SA-05: lays Hot Shelter's hung platform without its object's children, tipped about z alone", () => {
        const at = (ang: [number, number, number]) =>
            box(
                land({
                    stage: HOT_SHELTER,
                    step: SA_BANJI.step,
                    write: ram => {
                        ram.skipTo(SA_BANJI.platform);
                        const platform = ram.object({});
                        ram.u32(platform + 4, ram.floor(0, 0, SIZE, 0));
                        ram.u32(platform + 44, ram.object({ model: ram.floor(500, 500, SIZE, 0) }));
                    },
                    entry: { ang },
                }),
            );
        expect(at([QUARTER, QUARTER / 2, 0])).toEqual({ x: [95, 105], y: [20, 20], z: [295, 305] });
        expect(at([0, 0, QUARTER]).y).toEqual([15, 25]);
    });

    it.each([0, 1, 2])("SA-05: stands Hot Shelter's lift at the top of act %i's shaft, level, not at its entry", act => {
        /* a top and a bottom an act */
        const shafts = Array.from({ length: 18 }, (_, i) => 1000 + i * 100);
        const triangles = land({
            stage: HOT_SHELTER,
            act,
            step: SA_SHELTER_ELEVATOR.step,
            write: ram => {
                objectAt(ram, SA_SHELTER_ELEVATOR.car, SIZE);
                floats(ram, SA_SHELTER_ELEVATOR.shafts, shafts);
            },
            entry: { ang: [QUARTER, QUARTER / 2, QUARTER] },
        });
        const [x = 0, y = 0, z = 0] = shafts.slice(act * 6);
        expect(box(triangles)).toEqual({ x: [x - 5, x + 5], y: [y, y], z: [z - 5, z + 5] });
    });

    const shelterBridge = (ang: [number, number, number], who?: string) =>
        land({
            stage: HOT_SHELTER,
            step: SA_SHELTER_BRIDGE.step,
            write: ram => {
                floats(ram, SA_SHELTER_BRIDGE.y, [60, -700, 50]);
                offCentre(ram, SA_SHELTER_BRIDGE.walkway, 10);
                offCentre(ram, SA_SHELTER_BRIDGE.hub, 30);
                offCentre(ram, SA_SHELTER_BRIDGE.arm, 20);
            },
            entry: { ang },
            who,
        });

    it("SA-05: lays Hot Shelter's bridge where its code says, the walkway out along the way it faces", () => {
        const pieces = (ang: [number, number, number]) => {
            const t = shelterBridge(ang);
            return Array.from({ length: t.length / 2 }, (_, i) => box(t.slice(i * 2, i * 2 + 2)));
        };
        const square = (x: number, z: number, size: number) => ({ x: [x - size / 2, x + size / 2], y: [60, 60], z: [z - size / 2, z + size / 2] });
        expect(pieces([7, 0, 0])).toEqual([square(20, -650, 10), square(20, -700, 20), square(20, -700, 30)]);
        expect(pieces([0, QUARTER, 0])).toEqual([square(50, -720, 10), square(0, -720, 20), square(0, -720, 30)]);
    });

    const RED_MOUNTAIN = 5;
    const square = (half: number, y = 20) => ({ x: [100 - half, 100 + half], y: [y, y], z: [300 - half, 300 + half] });

    it.each([
        [0, 0, 10],
        [2.9, 2, 20],
        [5, 5, 30],
        [6, 0, 10],
        [-1, 0, 10],
    ])("SA-05: lays Red Mountain's rubble of scale z %f as rock %i, the first when it names none", (pickedBy, index, size) => {
        const write = (ram: FakeRam) => {
            SA_RUBBLE.forEach((rock, i) => objectAt(ram, rock, i === 0 ? 10 : i === 2 ? 20 : i === 5 ? 30 : 90));
        };
        expect(SA_RUBBLE[index]).toBeDefined();
        /* a fifth over the entry's scale: 0.8 + 0.2 */
        expect(box(land({ stage: RED_MOUNTAIN, step: 0x0c90fb40, write, entry: { scl: [0.8, 3, pickedBy] } }))).toEqual(square(size / 2));
        expect(box(land({ stage: RED_MOUNTAIN, step: 0x0c90fefa, write, entry: { scl: [3, 0.8, pickedBy] } }))).toEqual(square(size / 2));
    });

    it("SA-05: stretches Red Mountain's scaffold by one more than its entry's scale, an axis each, turned about y alone", () => {
        const at = (ang: [number, number, number]) => box(land({ stage: RED_MOUNTAIN, step: 0x0c90f500, write: ram => objectAt(ram, 0x0ca82900, SIZE), entry: { scl: [1, 5, 0], ang } }));
        expect(at([0, 0, 0])).toEqual({ x: [90, 110], y: [20, 20], z: [295, 305] });
        expect(at([QUARTER, QUARTER, 0])).toEqual({ x: [95, 105], y: [20, 20], z: [290, 310] });
    });

    it("SA-05: lays Red Mountain's toppled pillar at a tenth of its model's size, whatever its entry's scale (its targets and range)", () => {
        /* its far end is the object's child */
        const write = (ram: FakeRam) => {
            ram.skipTo(0x0ca3fb58);
            const pillar = ram.object({});
            ram.u32(pillar + 4, ram.floor(0, 0, 100, 0));
            ram.u32(pillar + 44, ram.object({ model: ram.floor(500, 0, 100, 0) }));
        };
        expect(box(land({ stage: RED_MOUNTAIN, step: 0x0c910720, write, entry: { scl: [4, 300, 0] } }))).toEqual({ x: [95, 155], y: [20, 20], z: [295, 305] });
    });

    it.each([
        [2, 0x0c908e20, 0x0c9c5cbc],
        [2, 0x0c908e66, 0x0c9c73a8],
        [2, 0x0c90926a, 0x0c9c5cbc],
        [5, 0x0c90f4a0, 0x0ca7eda8],
        [5, 0x0c90f4ac, 0x0ca7fcfc],
        [8, 0x0c905a08, 0x0ca536b4],
    ])('SA-05: hangs the rope bridge of stage %i step %i level, turned about y', (stage, step, model) => {
        const write = (ram: FakeRam) => {
            const at = (address: number) => new FakeRam(address, 0x400).floor(20, 0, SIZE, 0) - address;
            ram.skipTo(model - at(model));
            expect(ram.floor(20, 0, SIZE, 0)).toBe(model);
        };
        expect(box(land({ stage, step, write, entry: { ang: [QUARTER, QUARTER, QUARTER] } }))).toEqual({ x: [95, 105], y: [20, 20], z: [275, 285] });
    });

    it.each([
        [0x0c90d6e0, 0x0ca9aa04],
        [0x0c90d8fa, 0x0ca9ef08],
    ])("SA-05: stands Ice Cap's join of step %i where its object's own position puts it, not at its entry", (step, object) => {
        const write = (ram: FakeRam) => {
            ram.skipTo(object);
            const join = ram.object({ pos: { x: 1000, y: 7, z: -40 } });
            ram.u32(join + 4, ram.floor(0, 0, SIZE, 0));
        };
        expect(box(land({ stage: 8, step, write, entry: { ang: [QUARTER, QUARTER, 0] } }))).toEqual({ x: [995, 1005], y: [7, 7], z: [-45, -35] });
    });

    it("SA-05: stands Ice Cap's first join in the act it leads into too, which no set file does, and not in the third", () => {
        const { object } = SA_ICE_CAP_JOINED;
        const ram = new FakeRam(object);
        const join = ram.object({ pos: { x: 1000, y: 7, z: -40 } });
        ram.u32(join + 4, ram.floor(0, 0, SIZE, 0));
        expect(join).toBe(object);
        const at = (act: number) => placedGround(memoryOf([{ name: 'module', origin: object, data: ram.data }]), 8, act, filesOf({})).flatMap(p => p.triangles);
        expect(box(at(1))).toEqual({ x: [995, 1005], y: [7, 7], z: [-45, -35] });
        expect(at(2)).toEqual([]);
    });

    it.each([
        [0x0c90d4f2, 0x0ca63dd4],
        [0x0c90d4f6, 0x0ca64924],
        [0x0c90d4fa, 0x0ca654f0],
        [0x0c90d4fe, 0x0ca6604c],
    ])("SA-05: sizes Ice Cap's snow mound of step %i by its entry's own scale, tipped with it", (step, object) => {
        const at = (ang: [number, number, number]) => box(land({ stage: 8, step, write: ram => objectAt(ram, object, SIZE), entry: { scl: [2, 1, 3], ang } }));
        expect(at([0, 0, 0])).toEqual({ x: [90, 110], y: [20, 20], z: [285, 315] });
        expect(at([QUARTER, 0, 0]).y).toEqual([5, 35]);
    });

    /* an object with a child 500 off, which its task leaves out */
    const withDoors = (ram: FakeRam, address: number, pos = { x: 0, y: 0, z: 0 }) => {
        ram.skipTo(address);
        const object = ram.object({ pos });
        ram.u32(object + 4, ram.floor(0, 0, SIZE, 0));
        ram.u32(object + 44, ram.object({ model: ram.floor(500, 500, SIZE, 0) }));
    };

    it.each(SA_CITY_ELEVATORS)("SA-05: lays the floor of Station Square's lift of step %i, without its doors, turned about y alone", (step, floor) => {
        const at = (ang: [number, number, number]) => box(land({ stage: 26, step, write: ram => withDoors(ram, floor), entry: { ang } }));
        expect(at([QUARTER, 0, QUARTER])).toEqual(square(5));
        expect(at([0, QUARTER / 2, 0])).toEqual(square(7.07));
    });

    it("SA-05: lays the Egg Carrier's bridge where its own object stands, not at its entry", () => {
        const write = (ram: FakeRam) => withDoors(ram, SA_CARRIER_BRIDGE.object, { x: 1000, y: 7, z: -40 });
        expect(box(land({ stage: 32, step: SA_CARRIER_BRIDGE.step, write, entry: { ang: [QUARTER, QUARTER / 2, 0] } }))).toEqual({ x: [995, 1005], y: [7, 7], z: [-45, -35] });
    });

    it("SA-32: puts the ground a field's code makes at the code's point, off by its own place only where its task adds it, in its act alone", () => {
        for (const made of SA_FIELD_GROUND) {
            const objects = new FakeRam(Math.min(...made.objects), 0x1000);
            made.objects.forEach((o, i) => {
                objects.skipTo(o);
                const object = objects.object({ pos: { x: 100 * i, y: 3, z: 0 } });
                objects.u32(object + 4, objects.floor(0, 0, SIZE, 0));
            });
            const point = new FakeRam(made.at);
            floats(point, made.at, [1000, 50, -700]);
            const mem = memoryOf([
                { name: 'objects', origin: objects.origin, data: objects.data },
                { name: 'point', origin: point.origin, data: point.data },
            ]);
            const at = (act: number) => placedGround(mem, made.stage, act, filesOf({})).flatMap(p => p.triangles);
            const [shift, up] = made.ownPos ? [100 * (made.objects.length - 1), 3] : [0, 0];
            expect(box(at(made.act))).toEqual({ x: [995, 1005 + shift], y: [50 + up, 50 + up], z: [-705, -695] });
            expect(at(0)).toEqual([]);
        }
    });

    it("SA-05: leaves out Sonic's file in a stage only others play (Hot Shelter)", () => {
        expect(shelterBridge([0, 0, 0], 'A')).not.toHaveLength(0);
        expect(shelterBridge([0, 0, 0], 'S')).toEqual([]);
    });
});

describe("Emerald Coast's bridge", () => {
    const bridgeMem = (edit: (ram: FakeRam) => void = () => {}) => {
        const ram = new FakeRam(0x8c900000, 0x140000);
        layBridge(ram);
        edit(ram);
        return memoryOf([{ name: 'module', origin: ram.origin, data: ram.data }]);
    };
    const noFiles = filesOf({});

    it('SA-05: lays an end, the planks and an end along x, at the calm sea', () => {
        const triangles = placedGround(bridgeMem(), SA_BRIDGE.stage, SA_BRIDGE.act, noFiles).flatMap(p => p.triangles);
        const { x, z, length, firstPlank, plankStep, endSize, plankSize } = FAKE_BRIDGE;
        /* a floor is two triangles, its pieces in the order laid */
        const pieces = Array.from({ length: triangles.length / 2 }, (_, i) => box(triangles.slice(i * 2, i * 2 + 2)));
        const piece = (along: number, size: number, y: number) => ({ x: [x + along - size / 2, x + along + size / 2], y: [y, y], z: [z - size / 2, z + size / 2] });
        expect(pieces).toEqual([
            piece(0, endSize, -1.5),
            ...[0, 1, 2].map(i => piece(firstPlank + i * plankStep, plankSize, 7)),
            piece(length, endSize, -1.5),
        ]);
    });

    it('SA-05: is in the first act only', () => {
        expect(placedGround(bridgeMem(), SA_BRIDGE.stage, 1, noFiles)).toEqual([]);
    });

    it("SA-05: refuses constants that make no whole number of planks, or too many: they're not where it reads them", () => {
        const withStep = (v: number) => placedGround(bridgeMem(ram => ram.f32(0x80000000 + SA_BRIDGE.plankStep, v)), SA_BRIDGE.stage, SA_BRIDGE.act, noFiles);
        expect(() => withStep(7)).toThrow(/planks/);
        expect(() => withStep(0)).toThrow(/planks/);
        expect(() => withStep(0.03125)).toThrow(/1281 planks/);
    });
});
