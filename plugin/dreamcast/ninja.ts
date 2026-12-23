import type { Memory } from './memory.js';

/*
 * SEGA's Ninja library's basic models, as a Dreamcast game holds them in RAM: a tree of nodes
 * (NJS_OBJECT), each placing a model (NJS_MODEL: points and meshsets of polygons) in its parent.
 * The layouts are reshaped/sonic-adventure's sdk/include/njtypes.h (facts, no code); a node turns
 * as sdk/ninja/njRotateY.c's FSCA shows Ninja turning (right-handed: Y takes x towards -z).
 * Ninja's points are rows, multiplied on the matrix's left: njRotateXYZ sets m to Rx·Ry·Rz·m, so
 * a point turns about X first, then Y, then Z, the order the game's land collision turns in. These
 * matrices take column points, so the factors run the other way.
 */

export interface Vec3 {
    x: number;
    y: number;
    z: number;
}

export type Triangle = readonly [Vec3, Vec3, Vec3];

/* NJS_OBJECT: evalflags, model, pos[3], ang[3], scl[3], child, sibling */
const OBJECT = { evalflags: 0, model: 4, pos: 8, ang: 20, scl: 32, child: 44, sibling: 48 } as const;
/* NJS_MODEL: points, normals, nbPoint, meshsets, mats, nbMeshset (Uint16), nbMat */
const MODEL = { points: 0, nbPoint: 8, meshsets: 12, mats: 16, nbMeshset: 20 } as const;
/* NJS_MESHSET: type_matId (Uint16), nbMesh (Uint16), meshes, attrs, normals, vertcolor, vertuv */
const MESHSET = { typeMat: 0, nbMesh: 2, meshes: 4, bytes: 24 } as const;
/* NJS_MATERIAL: diffuse, specular, exponent, attr_texId, attrflags */
const MATERIAL = { attrflags: 16, bytes: 20 } as const;
/* ninja.h's NJD_FLAG_DOUBLE_SIDE: the game collides with both faces */
const DOUBLE_SIDE = 0x00800000;

const MESHSET_MASK = 0xc000;
const MESHSET_3 = 0x0000;
const MESHSET_4 = 0x4000;
/* polygon.c's strip count, and NJD_TRIMESH_END: the strip's first triangle winds the other way */
const STRIP_COUNT = 0x7fff;
const STRIP_REVERSED = 0x8000;

/** A tree deeper or wider than any model has: a node that is its own child or sibling loops. */
const MAX_DEPTH = 64;
const MAX_NODES = 100_000;
/** More points or polygons in one model than RAM could hold: a wrong pointer, not a model. */
const MAX_POINTS = 65535;

const ANGLE_UNIT = (2 * Math.PI) / 0x10000;

/** A 3 × 4 matrix, rows of [x, y, z, translation], applied to a column point. */
export type Matrix = readonly [number, number, number, number, number, number, number, number, number, number, number, number];

export const IDENTITY: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

export function multiply(a: Matrix, b: Matrix): Matrix {
    const [a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11] = a;
    const [b0, b1, b2, b3, b4, b5, b6, b7, b8, b9, b10, b11] = b;
    return [
        a0 * b0 + a1 * b4 + a2 * b8,
        a0 * b1 + a1 * b5 + a2 * b9,
        a0 * b2 + a1 * b6 + a2 * b10,
        a0 * b3 + a1 * b7 + a2 * b11 + a3,
        a4 * b0 + a5 * b4 + a6 * b8,
        a4 * b1 + a5 * b5 + a6 * b9,
        a4 * b2 + a5 * b6 + a6 * b10,
        a4 * b3 + a5 * b7 + a6 * b11 + a7,
        a8 * b0 + a9 * b4 + a10 * b8,
        a8 * b1 + a9 * b5 + a10 * b9,
        a8 * b2 + a9 * b6 + a10 * b10,
        a8 * b3 + a9 * b7 + a10 * b11 + a11,
    ];
}

export const apply = (m: Matrix, p: Vec3): Vec3 => ({
    x: m[0] * p.x + m[1] * p.y + m[2] * p.z + m[3],
    y: m[4] * p.x + m[5] * p.y + m[6] * p.z + m[7],
    z: m[8] * p.x + m[9] * p.y + m[10] * p.z + m[11],
});

const translate = (x: number, y: number, z: number): Matrix => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
const scale = (x: number, y: number, z: number): Matrix => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0];
export function rotateX(angle: number): Matrix {
    const c = Math.cos(angle * ANGLE_UNIT);
    const s = Math.sin(angle * ANGLE_UNIT);
    return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0];
}
export function rotateY(angle: number): Matrix {
    const c = Math.cos(angle * ANGLE_UNIT);
    const s = Math.sin(angle * ANGLE_UNIT);
    return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0];
}
export function rotateZ(angle: number): Matrix {
    const c = Math.cos(angle * ANGLE_UNIT);
    const s = Math.sin(angle * ANGLE_UNIT);
    return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0];
}

/** The polygons of one meshset, as triangles of point indices, each wound as the game collides
 * with it (its front is the side (b - a) × (c - a) points to): a quad is two, an N-gon and a strip
 * each a run of consecutive triples, every other one turned (polygon.c's mesh_add_model and
 * strip_next, which takes NJD_MESHSET_N as a strip). */
function meshsetTriangles(mem: Memory, meshset: number, nbPoint: number): Array<[number, number, number]> {
    const kind = mem.u16(meshset + MESHSET.typeMat) & MESHSET_MASK;
    const count = mem.u16(meshset + MESHSET.nbMesh);
    let at = mem.u32(meshset + MESHSET.meshes);
    const out: Array<[number, number, number]> = [];
    const index = (): number => {
        const i = mem.s16(at);
        at += 2;
        if (i < 0 || i >= nbPoint) throw new Error(`a polygon names point ${i} of ${nbPoint}`);
        return i;
    };
    for (let n = 0; n < count; n++) {
        if (kind === MESHSET_3) {
            out.push([index(), index(), index()]);
        } else if (kind === MESHSET_4) {
            const [a, b, c, d] = [index(), index(), index(), index()];
            out.push([a, b, c], [b, d, c]);
        } else {
            const header = mem.u16(at);
            at += 2;
            const points = header & STRIP_COUNT;
            const reversed = header & STRIP_REVERSED ? 1 : 0;
            const run: number[] = [];
            for (let k = 0; k < points; k++) run.push(index());
            for (let k = 2; k < run.length; k++) {
                const [p, q, r] = [run[k - 2], run[k - 1], run[k]];
                if (p === undefined || q === undefined || r === undefined) throw new Error('a polygon ran short');
                out.push((k + reversed) % 2 === 0 ? [p, q, r] : [p, r, q]);
            }
        }
    }
    return out;
}

/** Whether a meshset's material is two-sided; a model with no materials has none (mesh_add_model). */
function twoSided(mem: Memory, model: number, meshset: number): boolean {
    const mats = mem.u32(model + MODEL.mats);
    if (mats === 0) return false;
    const mat = mem.u16(meshset + MESHSET.typeMat) & ~MESHSET_MASK;
    return (mem.u32(mats + mat * MATERIAL.bytes + MATERIAL.attrflags) & DOUBLE_SIDE) !== 0;
}

/** A model's triangles, placed by the matrix, each wound with its front the side the game
 * collides with; a two-sided one is there both ways. */
export function modelTriangles(mem: Memory, model: number, m: Matrix): Triangle[] {
    const nbPoint = mem.s32(model + MODEL.nbPoint);
    if (nbPoint < 0 || nbPoint > MAX_POINTS) throw new Error(`a model at 0x${model.toString(16)} with ${nbPoint} points`);
    const pointsAt = mem.u32(model + MODEL.points);
    const points: Vec3[] = [];
    for (let i = 0; i < nbPoint; i++) {
        const p = pointsAt + i * 12;
        points.push(apply(m, { x: mem.f32(p), y: mem.f32(p + 4), z: mem.f32(p + 8) }));
    }
    const meshsets = mem.u32(model + MODEL.meshsets);
    const nbMeshset = mem.u16(model + MODEL.nbMeshset);
    const out: Triangle[] = [];
    for (let s = 0; s < nbMeshset; s++) {
        const meshset = meshsets + s * MESHSET.bytes;
        const both = twoSided(mem, model, meshset);
        for (const [a, b, c] of meshsetTriangles(mem, meshset, nbPoint)) {
            const [pa, pb, pc] = [points[a], points[b], points[c]];
            if (!pa || !pb || !pc) continue;
            out.push([pa, pb, pc]);
            if (both) out.push([pa, pc, pb]);
        }
    }
    return out;
}

/** Where a node stands in its parent: moved, turned (0x10000 a turn) and scaled. */
export interface Pose {
    readonly pos: Vec3;
    readonly ang: Vec3;
    readonly scl: Vec3;
}

const vec = (read: (at: number) => number, at: number): Vec3 => ({ x: read(at), y: read(at + 4), z: read(at + 8) });

const poseOf = (mem: Memory, node: number): Pose => ({
    pos: vec(a => mem.f32(a), node + OBJECT.pos),
    ang: vec(a => mem.s32(a), node + OBJECT.ang),
    scl: vec(a => mem.f32(a), node + OBJECT.scl),
});

const poseMatrix = ({ pos, ang, scl }: Pose): Matrix =>
    [translate(pos.x, pos.y, pos.z), rotateZ(ang.z), rotateY(ang.y), rotateX(ang.x), scale(scl.x, scl.y, scl.z)].reduce(multiply);

/** One model's triangles where a task poses it, with no children: a task that copies only a model
 * into the world. */
export const collisionModel = (mem: Memory, model: number, pose: Pose): Triangle[] => modelTriangles(mem, model, poseMatrix(pose));

/** The model an object draws. */
export const modelOf = (mem: Memory, object: number): number => mem.u32(object + OBJECT.model);

/** A point of an object, where its pose puts it. */
export const posedPoint = (pose: Pose, p: Vec3): Vec3 => apply(poseMatrix(pose), p);

/** The triangles the game collides with for one object: the root and its children (each child's siblings too), every node
 * placed by its position, turn and scale whatever its flags, hidden ones included; the root's own
 * siblings are other things, not this one. A model pointer in `placeholders` draws nothing. The
 * root stands where it says, or at `rootPose`, as a task that copies a model into the world poses
 * its copy. */
export function collisionTriangles(
    mem: Memory,
    root: number,
    placeholders: ReadonlySet<number> = new Set(),
    rootPose: Pose = poseOf(mem, root),
): Triangle[] {
    const out: Triangle[] = [];
    let nodes = 0;
    const add = (node: number, pose: Pose, parent: Matrix, depth: number) => {
        if (depth > MAX_DEPTH || ++nodes > MAX_NODES) throw new Error(`a model tree that loops at 0x${node.toString(16)}`);
        const m = multiply(parent, poseMatrix(pose));
        for (let child = mem.u32(node + OBJECT.child); child !== 0; child = mem.u32(child + OBJECT.sibling)) add(child, poseOf(mem, child), m, depth + 1);
        const model = mem.u32(node + OBJECT.model);
        if (model !== 0 && !placeholders.has(model)) for (const t of modelTriangles(mem, model, m)) out.push(t);
    };
    add(root, rootPose, IDENTITY, 0);
    return out;
}
