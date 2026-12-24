import { describe, expect, it } from 'vitest';
import { EVAL, FakeRam, MESH } from './fixtures/fake-ninja.js';
import { memoryOf } from './memory.js';
import { collisionTriangles, drawnFaces, startPoint, NJD_FLAG, type Triangle, type Vec3 } from './ninja.js';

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

describe('drawnFaces', () => {
    const facesOf = (ram: FakeRam, root: number, at?: Vec3) => drawnFaces(memoryOf([{ name: 'module', origin: ORIGIN, data: ram.data }]), root, { at });
    const LOOK = { flags: NJD_FLAG.texture, argb: 0x80102030, texture: 7 };
    const round = (v: Vec3) => [v.x, v.y, v.z].map(n => Math.round(n * 1000) / 1000 + 0);
    const firstPoints = (faces: ReturnType<typeof facesOf>) => faces.filter((_, i) => i % 2 === 0).map(f => round(f.corners[0].pos));

    it("gives each corner its own uv by its place in the list, its point's normal, and the material", () => {
        const ram = new FakeRam(ORIGIN);
        const normals = [0, 1, 2, 3].map(i => ({ x: i, y: 0, z: -1 }));
        const uvs = [[0, 0], [0, 256], [256, 0], [128, -64], [64, 512], [32, 16]] as const;
        const [a, b] = facesOf(ram, ram.object({ model: ram.square({ ...LOOK, normals, uvs }) }));
        expect(a?.material).toEqual({ rgba: [0x10, 0x20, 0x30, 0x80], texture: 7, flags: NJD_FLAG.texture });
        expect(a?.corners.map(c => [c.u, c.v, c.normal?.x])).toEqual([[0, 0, 0], [0, 1, 2], [1, 0, 1]]);
        expect(b?.corners.map(c => [c.u, c.v, c.normal?.x])).toEqual([[0.5, -0.25, 1], [0.25, 2, 2], [0.125, 0.0625, 3]]);
    });

    it('turns a normal with its node and leaves it where it is', () => {
        const ram = new FakeRam(ORIGIN);
        const model = ram.square({ ...LOOK, normals: Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: -1 })) });
        const [face] = facesOf(ram, ram.object({ model, flags: 0, pos: { x: 9, y: 9, z: 9 }, ang: { x: 0, y: QUARTER, z: 0 } }));
        const normal = face?.corners[0].normal;
        expect(normal && round(normal)).toEqual([-1, 0, 0]);
    });

    it("draws siblings and children where the task stands them, but not a hidden node's model nor what hangs off a node that breaks", () => {
        const ram = new FakeRam(ORIGIN);
        const model = ram.square(LOOK);
        const at = (x: number, more: Parameters<FakeRam['object']>[0]) => ram.object({ model, flags: EVAL.unitAng | EVAL.unitScl, pos: { x, y: 0, z: 0 }, ...more });
        const unseen = at(1000, {});
        const broken = at(40, { flags: EVAL.unitAng | EVAL.unitScl | EVAL.break, child: unseen });
        const underHidden = at(5, {});
        const hidden = at(20, { flags: EVAL.unitAng | EVAL.unitScl | EVAL.hide, child: underHidden, sibling: broken });
        const root = at(10, { sibling: hidden });
        expect(firstPoints(facesOf(ram, root, { x: 100, y: 1, z: 2 }))).toEqual([[109, 0, 2], [124, 0, 2], [139, 0, 2]]);
    });

    it('takes no pose a node says to skip, and turns a Z, X, Y one in that order', () => {
        const ram = new FakeRam(ORIGIN);
        const model = ram.square(LOOK);
        const posed = { model, pos: { x: 5, y: 0, z: 0 }, ang: { x: QUARTER, y: 0, z: QUARTER }, scl: { x: 3, y: 3, z: 3 } };
        const point = (flags: number) => firstPoints(facesOf(ram, ram.object({ ...posed, flags })))[0];
        expect(point(EVAL.unitPos | EVAL.unitAng | EVAL.unitScl)).toEqual([-1, -1, 0]);
        /* X first: (-1, 0, -1), then Z. Z first: (1, -1, 0), then X */
        expect(point(EVAL.unitPos | EVAL.unitScl)).toEqual([0, -1, -1]);
        expect(point(EVAL.unitPos | EVAL.unitScl | EVAL.zxy)).toEqual([1, 0, -1]);
    });

    it('turns a thing about Y after it stands off its middle, as a part repeated round a body', () => {
        const ram = new FakeRam(ORIGIN);
        const root = ram.object({ model: ram.square(LOOK) });
        const faces = drawnFaces(memoryOf([{ name: 'module', origin: ORIGIN, data: ram.data }]), root, { at: { x: 0, y: 5, z: 10 }, turn: QUARTER });
        expect(firstPoints(faces)).toEqual([[10, 4, 1]]);
    });

    describe('playing a motion', () => {
        /* four nodes: the root, a child, the child's child under one that breaks off, the child's sibling */
        const FAR = { x: 500, y: 0, z: 0 };
        function posed(first: number, motionOf: (ram: FakeRam) => number, secondFlags = 0) {
            const ram = new FakeRam(ORIGIN);
            const model = ram.square(LOOK);
            const last = ram.object({ model, flags: 0, pos: { x: 7, y: 0, z: 0 } });
            const second = ram.object({ model, flags: secondFlags, pos: FAR, sibling: last });
            const root = ram.object({ model, flags: first, pos: FAR, child: second });
            const motion = motionOf(ram);
            const mem = memoryOf([{ name: 'module', origin: ORIGIN, data: ram.data }]);
            return firstPoints(drawnFaces(mem, root, { motion: { mem, at: motion } }));
        }

        it("takes each node's first key, whatever its flags say to skip, and its own place where it has none", () => {
            const points = posed(EVAL.unitPos | EVAL.break, ram => ram.motion([{ pos: { x: 10, y: 0, z: 0 } }, { pos: { x: 0, y: 20, z: 0 } }, {}]));
            expect(points).toEqual([[9, -1, 0], [9, 19, 0], [16, -1, 0]]);
        });

        it('has no record for a node the motion skips, which keeps its own place', () => {
            const points = posed(0, ram => ram.motion([{ pos: { x: 10, y: 0, z: 0 } }, { pos: { x: 0, y: 30, z: 0 } }]), EVAL.skip);
            expect(points).toEqual([[9, -1, 0], [509, -1, 0], [9, 29, 0]]);
        });

        it("turns every node in the root's order", () => {
            const both = { ang: { x: QUARTER, y: 0, z: QUARTER } };
            const turned = (flags: number) => posed(flags, ram => ram.motion([{ pos: { x: 0, y: 0, z: 0 } }, { pos: { x: 0, y: 0, z: 0 }, ...both }, {}]))[1];
            expect(turned(0)).toEqual([0, -1, -1]);
            expect(turned(EVAL.zxy)).toEqual([1, 0, -1]);
        });

        it('puts a point of the root where the motion starts it, turned with it', () => {
            const ram = new FakeRam(ORIGIN);
            const root = ram.object({ model: ram.square(LOOK), flags: 0, pos: FAR });
            const at = ram.motion([{ pos: { x: 10, y: 50, z: 0 }, ang: { x: 0, y: 0, z: QUARTER } }]);
            const mem = memoryOf([{ name: 'module', origin: ORIGIN, data: ram.data }]);
            const p = startPoint(mem, root, { mem, at }, { x: 0, y: -4, z: 3 });
            expect([p.x, p.y, p.z].map(v => Math.round(v))).toEqual([14, 50, 3]);
        });

        it("refuses what isn't a node motion, and one that starts late", () => {
            const broken = (change: (ram: FakeRam, motion: number) => void) => () =>
                posed(0, ram => {
                    const motion = ram.motion([{ pos: { x: 1, y: 0, z: 0 } }, {}, {}]);
                    change(ram, motion);
                    return motion;
                });
            expect(broken((ram, motion) => ram.u16(motion + 8, 0x10))).toThrow(/no node motion/);
            /* the first key written is the first thing after the model and its three nodes */
            const LATE = 5;
            const lateKey = () =>
                posed(0, ram => {
                    const at = ram.alloc(0);
                    const motion = ram.motion([{ pos: { x: 1, y: 0, z: 0 } }, {}, {}]);
                    ram.u32(at, LATE);
                    return motion;
                });
            expect(lateKey).toThrow(/no key at its start/);
        });
    });

    it('refuses a tree that loops', () => {
        const ram = new FakeRam(ORIGIN);
        const root = ram.object({ model: ram.square(LOOK) });
        ram.u32(root + 48, root);
        expect(() => facesOf(ram, root)).toThrow(/loops/);
    });
});
