import { describe, expect, it } from 'vitest';
import { FakeRam } from '../../dreamcast/fixtures/fake-ninja.js';
import { memoryOf, type Loaded, type Memory } from '../../dreamcast/memory.js';
import type { Triangle } from '../../dreamcast/ninja.js';
import { FAKE_BRIDGE, layBridge, objectAt } from '../fixtures/fake-lands.js';
import { fakeSetFile, type FakeEntry } from '../fixtures/fake-sets.js';
import { SA_STAGE_ACTS } from '../rooms.js';
import { SA_SURFACE } from './lands.js';
import { placedGround, SA_BRIDGE, SA_GROUND_KINDS } from './placed.js';
import { SA_OBJECT_LISTS } from './sets.js';

const QUARTER = 0x4000;
const SIZE = 10;
const OTHER_STEP = 0x8c123456;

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
    const nameOf = (stage: number, suffix: string) => `SONICADV/SET${String(stage).padStart(2, '0')}${String(act(stage)).padStart(2, '0')}${suffix}.BIN`;
    function memWith(kind: (typeof SA_GROUND_KINDS)[number]): Memory {
        const ram = new FakeRam(kind.object);
        objectAt(ram, kind.object, SIZE);
        return memoryOf([{ name: 'module', origin: kind.object, data: ram.data }, ...listOf(kind.stage, act(kind.stage), [OTHER_STEP, kind.step])]);
    }

    it.each(SA_GROUND_KINDS.map(k => [`0x${k.step.toString(16)}`, k] as const))('SA-05: stands the object of step %s on its entry, solid', (_, kind) => {
        const files = filesOf({ [nameOf(kind.stage, 'S')]: [{ kind: 0, pos: [900, 900, 900] }, { kind: 1, pos: [100, 20, 300], ang: [0, 0, 0] }] });
        const land = placedGround(memWith(kind), kind.stage, act(kind.stage), files);
        expect(land.map(p => p.flags)).toEqual([SA_SURFACE.solid]);
        expect(box(land.flatMap(p => p.triangles))).toEqual({ x: [95, 105], y: [20, 20], z: [295, 305] });
    });

    it.each(SA_GROUND_KINDS.map(k => [`0x${k.step.toString(16)}`, k.turn, k] as const))('SA-05: turns the object of step %s as its task does (%s)', (_, turn, kind) => {
        const at = (ang: [number, number, number]) =>
            box(placedGround(memWith(kind), kind.stage, act(kind.stage), filesOf({ [nameOf(kind.stage, 'S')]: [{ kind: 1, pos: [0, 0, 0], ang }] })).flatMap(p => p.triangles));
        /* a turn of an eighth widens a square, whichever axis is level */
        expect(at([0, QUARTER / 2, 0]).x).toEqual(turn === 'none' ? [-5, 5] : [-7.07, 7.07]);
        /* tipped a quarter over, the floor stands on edge; a y-only object doesn't tip */
        const tipped = turn === 'xyz' ? [-5, 5] : [0, 0];
        expect([at([QUARTER, 0, 0]).y, at([0, 0, QUARTER]).y]).toEqual([tipped, tipped]);
    });

    it('SA-05: turns each object as its task does: about y alone, about all three, or not at all', () => {
        /* by step, from the tasks' sources (pier.c, connect_0.c and its kin, building.c; road.c,
         * sky_deck.c's sky_deck_model_world; rane.c), apart from the table */
        const yOnly = [0x0c903240, 0x0c912e80, 0x0c914dc0, 0x0c9159e0, 0x0c916bc0, 0x0c917a40, 0x0c918a60, 0x0c919a80, 0x0c91bd9c, 0x0c91bda6, 0x0c91be00];
        const allThree = [0x0c901f50, 0x0c901f56, 0x0c901f5c, 0x0c901fc6, 0x0c901fcc, 0x0c901fd2, 0x0c902038, 0x0c901fe4, 0x0c91c970, 0x0c91c97a, 0x0c91c984, 0x0c91c98e];
        const none = [0x0c90c952, 0x0c90c9a4, 0x0c90ca20, 0x0c90ca72, 0x0c90cac4, 0x0c90cb48, 0x0c90cb9a, 0x0c90cbec];
        const steps = (turn: string) => SA_GROUND_KINDS.filter(k => k.turn === turn).map(k => k.step).sort();
        expect(steps('y')).toEqual(yOnly.sort());
        expect(steps('xyz')).toEqual(allThree.sort());
        expect(steps('none')).toEqual(none.sort());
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
        expect(placedGround(memoryOf([]), 2, 0, filesOf({ 'SONICADV/SET0200S.BIN': [{ kind: 0, pos: [0, 0, 0] }] }))).toEqual([]);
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
