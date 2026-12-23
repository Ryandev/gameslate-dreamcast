import { describe, expect, it } from 'vitest';
import { EVAL, FakeRam, MESH } from './fixtures/fake-ninja.js';
import { memoryOf } from './memory.js';
import { collisionTriangles, type Triangle, type Vec3 } from './ninja.js';

const ORIGIN = 0x8c900000;
const QUARTER = 0x4000;
const SQUARE: Vec3[] = [
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 0, z: 1 },
    { x: 1, y: 0, z: 1 },
];
const trianglesOf = (ram: FakeRam, root: number, placeholders?: ReadonlySet<number>) =>
    collisionTriangles(memoryOf([{ name: 'module', origin: ORIGIN, data: ram.data }]), root, placeholders);
const rounded = (ts: readonly Triangle[]) =>
    ts.map(t => t.map(v => [v.x, v.y, v.z].map(n => Math.round(n * 1000) / 1000 + 0)));

describe('collisionTriangles', () => {
    it.each([
        ['a triangle list', MESH.tri, [[0, 1, 2], [1, 3, 2]], [[0, 1, 2], [1, 3, 2]]],
        ['a quad, as two', MESH.quad, [[0, 1, 2, 3]], [[0, 1, 2], [1, 3, 2]]],
        ['an N-gon, as a strip (as polygon.c reads it)', MESH.ngon, [[0, 1, 2, 3]], [[0, 1, 2], [1, 3, 2]]],
        ['a strip, every other triangle turned back to face its way', MESH.strip, [[0, 1, 2, 3]], [[0, 1, 2], [1, 3, 2]]],
        ['a strip that starts the other way, all of it facing back', MESH.strip, [[0, 1, 2, 3]], [[0, 2, 1], [1, 2, 3]], [true]],
        ['two strips, each by its own bit', MESH.strip, [[0, 1, 2], [0, 1, 2]], [[0, 1, 2], [0, 2, 1]], [false, true]],
    ])('reads %s', (_, kind, polys, expected, reversed: boolean[] = []) => {
        const ram = new FakeRam(ORIGIN);
        const root = ram.object({ model: ram.model(SQUARE, [{ kind, polys, reversed }]) });
        expect(trianglesOf(ram, root)).toEqual(expected.map(t => t.map(i => SQUARE[i])));
    });

    it('gives a two-sided material both faces, and a one-sided one its front', () => {
        const DOUBLE_SIDE = 0x00800000;
        const ram = new FakeRam(ORIGIN);
        /* a strip, whose kind sits in the same word as its material's number */
        const set = (material: number) => ({ kind: MESH.strip, material, polys: [[0, 1, 2]] });
        /* every flag but the two-sided one on the first material */
        const root = ram.object({ model: ram.model(SQUARE, [set(0), set(1)], [~DOUBLE_SIDE, DOUBLE_SIDE]) });
        expect(trianglesOf(ram, root)).toEqual([[0, 1, 2], [0, 1, 2], [0, 2, 1]].map(t => t.map(i => SQUARE[i])));
    });

    it('stands the root where a task poses it, and its children by their own values in that', () => {
        const ram = new FakeRam(ORIGIN);
        const model = ram.model([{ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 1, z: 0 }], [{ kind: MESH.tri, polys: [[0, 1, 2]] }]);
        const root = ram.object({ pos: { x: 500, y: 500, z: 500 }, child: ram.object({ model, pos: { x: 10, y: 0, z: 0 } }) });
        const mem = memoryOf([{ name: 'module', origin: ORIGIN, data: ram.data }]);
        const posed = collisionTriangles(mem, root, new Set(), { pos: { x: 0, y: 7, z: 0 }, ang: { x: 0, y: QUARTER, z: 0 }, scl: { x: 1, y: 1, z: 1 } });
        expect(rounded(posed)[0]?.[0]).toEqual([0, 7, -11]);
    });

    it("places a node by its position, turn and scale, a child in its parent's frame", () => {
        const ram = new FakeRam(ORIGIN);
        const model = ram.model([{ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 1, z: 0 }], [{ kind: MESH.tri, polys: [[0, 1, 2]] }]);
        /* the child, moved 10 along x in a parent turned a quarter about y (x̂ to -ẑ) and scaled 2 */
        const child = ram.object({ model, flags: EVAL.unitAng | EVAL.unitScl, pos: { x: 10, y: 0, z: 0 } });
        const root = ram.object({ flags: 0, ang: { x: 0, y: QUARTER, z: 0 }, scl: { x: 2, y: 2, z: 2 }, child });
        expect(rounded(trianglesOf(ram, root))).toEqual([
            [
                [0, 0, -22],
                [2, 0, -20],
                [0, 2, -20],
            ],
        ]);
    });

    it('turns a point about X first, then Y, then Z, as njRotateXYZ and mesh_add_tree do', () => {
        const ram = new FakeRam(ORIGIN);
        const model = ram.model([{ x: 1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }], [{ kind: MESH.tri, polys: [[0, 1, 2]] }]);
        /* x leaves x̂ where it is, then z turns it to ŷ; Z first would take x̂ to ŷ and X then to ẑ */
        const root = ram.object({ model, ang: { x: QUARTER, y: 0, z: QUARTER } });
        expect(rounded(trianglesOf(ram, root))[0]?.[0]).toEqual([0, 1, 0]);
    });

    it('collides with hidden and broken nodes and their children, as the game ignores those flags', () => {
        const ram = new FakeRam(ORIGIN);
        const model = ram.model(SQUARE, [{ kind: MESH.tri, polys: [[0, 1, 2]] }]);
        const hidden = ram.object({ model, flags: EVAL.hide | EVAL.break, child: ram.object({ model }) });
        expect(trianglesOf(ram, hidden)).toHaveLength(2);
    });

    it("places a node by its values even where its flags say they're unit", () => {
        const ram = new FakeRam(ORIGIN);
        const model = ram.model(SQUARE, [{ kind: MESH.tri, polys: [[0, 1, 2]] }]);
        const root = ram.object({ model, flags: EVAL.unitPos, pos: { x: 100, y: 0, z: 0 } });
        expect(trianglesOf(ram, root)[0]?.[0]).toEqual({ x: 100, y: 0, z: 0 });
    });

    it("walks a child's siblings, not the root's, and draws nothing for a placeholder model", () => {
        const ram = new FakeRam(ORIGIN);
        const model = ram.model(SQUARE, [{ kind: MESH.tri, polys: [[0, 1, 2]] }]);
        const child = ram.object({ model, sibling: ram.object({ model: 405, sibling: ram.object({ model }) }) });
        const root = ram.object({ model, child, sibling: ram.object({ model }) });
        expect(trianglesOf(ram, root, new Set([405]))).toHaveLength(3);
    });

    it('refuses a polygon naming a point the model lacks', () => {
        const ram = new FakeRam(ORIGIN);
        const root = ram.object({ model: ram.model(SQUARE, [{ kind: MESH.tri, polys: [[0, 1, 4]] }]) });
        expect(() => trianglesOf(ram, root)).toThrow(/point 4 of 4/);
    });

    it('refuses a node tree that loops', () => {
        const ram = new FakeRam(ORIGIN);
        const root = ram.object({});
        ram.u32(root + 44, root);
        expect(() => trianglesOf(ram, root)).toThrow(/loops/);
    });
});
