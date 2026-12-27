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
const MODEL = { points: 0, normals: 4, nbPoint: 8, meshsets: 12, mats: 16, nbMeshset: 20 } as const;
/* NJS_MESHSET: type_matId (Uint16), nbMesh (Uint16), meshes, attrs, normals, vertcolor, vertuv */
const MESHSET = { typeMat: 0, nbMesh: 2, meshes: 4, vertuv: 20, bytes: 24 } as const;
/* NJS_MATERIAL: diffuse, specular, exponent, attr_texId, attrflags */
const MATERIAL = { diffuse: 0, texId: 12, attrflags: 16, bytes: 20 } as const;
/* attr_texId's low bits: the texture's index in the texture list */
const TEXTURE_ID = 0x3fffffff;
/** ninja.h's NJD_FLAG_ bits of a material's attrflags that a picture needs. */
export const NJD_FLAG = {
    /** both faces are drawn, and the game collides with both */
    doubleSide: 0x00800000,
    /** the texture is a reflection, placed by the normal, not the uvs */
    env: 0x00400000,
    texture: 0x00200000,
    alpha: 0x00100000,
    ignoreLight: 0x02000000,
    /** no shine, whatever specular colour it has */
    ignoreSpecular: 0x00080000,
    clampU: 0x00010000,
    clampV: 0x00008000,
    flipU: 0x00040000,
    flipV: 0x00020000,
} as const;
/* evalflags (draw/tree.c): a node drawn where its parent is, unturned or unscaled whatever it
 * says, one whose model isn't drawn, one whose children aren't, one that turns Z, X, Y, and one a
 * motion has no record for */
const NJD_EVAL = { unitPos: 0x01, unitAng: 0x02, unitScl: 0x04, hide: 0x08, break: 0x10, zxy: 0x20, skip: 0x40 } as const;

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
const ZERO: Vec3 = { x: 0, y: 0, z: 0 };
const ONE: Vec3 = { x: 1, y: 1, z: 1 };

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

/** A corner of a polygon: the model's point, and the corner's place among the meshset's own, which
 * its uvs are listed by. */
interface Corner {
    readonly point: number;
    readonly nth: number;
}

/** The polygons of one meshset, as triangles of corners, each wound as the game collides
 * with it (its front is the side (b - a) × (c - a) points to): a quad is two, an N-gon and a strip
 * each a run of consecutive triples, every other one turned (polygon.c's mesh_add_model and
 * strip_next, which takes NJD_MESHSET_N as a strip). */
function meshsetTriangles(mem: Memory, meshset: number, nbPoint: number): Array<[Corner, Corner, Corner]> {
    const kind = mem.u16(meshset + MESHSET.typeMat) & MESHSET_MASK;
    const count = mem.u16(meshset + MESHSET.nbMesh);
    let at = mem.u32(meshset + MESHSET.meshes);
    const out: Array<[Corner, Corner, Corner]> = [];
    let nth = 0;
    const index = (): Corner => {
        const i = mem.s16(at);
        at += 2;
        if (i < 0 || i >= nbPoint) throw new Error(`a polygon names point ${i} of ${nbPoint}`);
        return { point: i, nth: nth++ };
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
            const run: Corner[] = [];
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
    return (mem.u32(mats + mat * MATERIAL.bytes + MATERIAL.attrflags) & NJD_FLAG.doubleSide) !== 0;
}

function pointCount(mem: Memory, model: number): number {
    const n = mem.s32(model + MODEL.nbPoint);
    if (n < 0 || n > MAX_POINTS) throw new Error(`a model at 0x${model.toString(16)} with ${n} points`);
    return n;
}

const readVectors = (mem: Memory, at: number, count: number): Vec3[] => Array.from({ length: count }, (_, i) => vec(a => mem.f32(a), at + i * 12));

/** A model's triangles, placed by the matrix, each wound with its front the side the game
 * collides with; a two-sided one is there both ways. */
export function modelTriangles(mem: Memory, model: number, m: Matrix): Triangle[] {
    const nbPoint = pointCount(mem, model);
    const points = readVectors(mem, mem.u32(model + MODEL.points), nbPoint).map(p => apply(m, p));
    const meshsets = mem.u32(model + MODEL.meshsets);
    const nbMeshset = mem.u16(model + MODEL.nbMeshset);
    const out: Triangle[] = [];
    for (let s = 0; s < nbMeshset; s++) {
        const meshset = meshsets + s * MESHSET.bytes;
        const both = twoSided(mem, model, meshset);
        for (const [a, b, c] of meshsetTriangles(mem, meshset, nbPoint)) {
            const [pa, pb, pc] = [points[a.point], points[b.point], points[c.point]];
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

const poseMatrix = ({ pos, ang, scl }: Pose, zxy = false): Matrix =>
    [
        translate(pos.x, pos.y, pos.z),
        ...(zxy ? [rotateY(ang.y), rotateX(ang.x), rotateZ(ang.z)] : [rotateZ(ang.z), rotateY(ang.y), rotateX(ang.x)]),
        scale(scl.x, scl.y, scl.z),
    ].reduce(multiply);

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

/** A model's material as a picture draws it. */
export interface Material {
    /** 0 to 255 each */
    readonly rgba: readonly [number, number, number, number];
    /** the texture's index in the texture list the model is drawn with */
    readonly texture: number;
    /** NJD_FLAG's bits */
    readonly flags: number;
}

export interface DrawnCorner {
    readonly pos: Vec3;
    /** its normal, turned and scaled with the node, not made unit length; none for a model without */
    readonly normal: Vec3 | undefined;
    /** 1 is the texture's whole side */
    readonly u: number;
    readonly v: number;
}

/** A triangle as the game draws it, its front the side (b - a) × (c - a) points to. */
export interface Face {
    readonly corners: readonly [DrawnCorner, DrawnCorner, DrawnCorner];
    readonly material: Material;
}

/* NJS_TEX: u and v, Sint16 each, 256 a texture's side */
const UV_UNIT = 256;
const PLAIN: Material = { rgba: [255, 255, 255, 255], texture: 0, flags: 0 };

function materialOf(mem: Memory, model: number, meshset: number): Material {
    const mats = mem.u32(model + MODEL.mats);
    if (mats === 0) return PLAIN;
    const at = mats + (mem.u16(meshset + MESHSET.typeMat) & ~MESHSET_MASK) * MATERIAL.bytes;
    const argb = mem.u32(at + MATERIAL.diffuse);
    return {
        rgba: [(argb >>> 16) & 255, (argb >>> 8) & 255, argb & 255, argb >>> 24],
        texture: mem.u32(at + MATERIAL.texId) & TEXTURE_ID,
        flags: mem.u32(at + MATERIAL.attrflags),
    };
}

function modelFaces(mem: Memory, model: number, m: Matrix): Face[] {
    const nbPoint = pointCount(mem, model);
    const points = readVectors(mem, mem.u32(model + MODEL.points), nbPoint).map(p => apply(m, p));
    const normalsAt = mem.u32(model + MODEL.normals);
    /* a normal turns with the node and doesn't move with it */
    const origin = apply(m, ZERO);
    const turned = (n: Vec3): Vec3 => {
        const p = apply(m, n);
        return { x: p.x - origin.x, y: p.y - origin.y, z: p.z - origin.z };
    };
    const normals = normalsAt === 0 ? undefined : readVectors(mem, normalsAt, nbPoint).map(turned);
    const out: Face[] = [];
    const meshsets = mem.u32(model + MODEL.meshsets);
    for (let s = 0; s < mem.u16(model + MODEL.nbMeshset); s++) {
        const meshset = meshsets + s * MESHSET.bytes;
        const material = materialOf(mem, model, meshset);
        const uvs = mem.u32(meshset + MESHSET.vertuv);
        const corner = ({ point, nth }: Corner): DrawnCorner => {
            const pos = points[point];
            if (!pos) throw new Error(`a polygon names point ${point} of ${nbPoint}`);
            const uv = uvs === 0 ? [0, 0] : [mem.s16(uvs + nth * 4) / UV_UNIT, mem.s16(uvs + nth * 4 + 2) / UV_UNIT];
            return { pos, normal: normals?.[point], u: uv[0] ?? 0, v: uv[1] ?? 0 };
        };
        for (const [a, b, c] of meshsetTriangles(mem, meshset, nbPoint)) out.push({ corners: [corner(a), corner(b), corner(c)], material });
    }
    return out;
}

const drawnPose = (p: Pose, flags: number): Pose => ({
    pos: flags & NJD_EVAL.unitPos ? ZERO : p.pos,
    ang: flags & NJD_EVAL.unitAng ? ZERO : p.ang,
    scl: flags & NJD_EVAL.unitScl ? ONE : p.scl,
});

/** A motion, and the memory it's in: a bank of motions counts its offsets from its own start. */
export interface Motion {
    readonly mem: Memory;
    readonly at: number;
    /** bytes its records start after where it names them: an NJB bank's list has a head */
    readonly headBytes?: number;
}

/* NJS_MOTION: mdata, nbFrame, type (Uint16), inp_fn (Uint16: how many factors a node's record has,
 * under its two interpolation bits) */
const MOTION = { mdata: 0, type: 8, inpFn: 10 } as const;
const NJD_MTYPE = { pos: 0x1, ang: 0x2, scl: 0x4, factors: 0x7 } as const;
const MAX_FACTORS = 4;
const INTERPOLATION_BITS = 0xc0;
/* NJS_MKEY_F and _A: the keyframe, then three values */
const KEY_VALUES = 4;

/** Each node's pose as a motion starts, asked for in the order the game draws them (draw/action.c):
 * the first key of each factor the motion moves, and the node's own value for the rest. */
function startingPoses({ mem, at, headBytes = 0 }: Motion): (own: Pose) => Pose {
    const type = mem.u16(at + MOTION.type);
    const factors = mem.u16(at + MOTION.inpFn) & ~INTERPOLATION_BITS;
    if ((type & ~NJD_MTYPE.factors) !== 0 || factors > MAX_FACTORS) throw new Error(`no node motion at 0x${at.toString(16)} (type ${type}, ${factors} factors)`);
    let record = mem.u32(at + MOTION.mdata) + headBytes;
    return own => {
        let factor = 0;
        const first = (bit: number, read: (a: number) => number, still: Vec3): Vec3 => {
            if (!(type & bit)) return still;
            const [keys, count] = [mem.u32(record + factor * 4), mem.u32(record + (factors + factor) * 4)];
            factor++;
            if (keys === 0) return still;
            if (count === 0 || mem.u32(keys) !== 0) throw new Error(`a motion at 0x${at.toString(16)} with no key at its start`);
            return vec(read, keys + KEY_VALUES);
        };
        const pose = {
            pos: first(NJD_MTYPE.pos, a => mem.f32(a), own.pos),
            ang: first(NJD_MTYPE.ang, a => mem.s32(a), own.ang),
            scl: first(NJD_MTYPE.scl, a => mem.f32(a), own.scl),
        };
        record += factors * 8;
        return pose;
    };
}

/** Where a task draws an object, and how it poses it. */
export interface Drawn {
    readonly at?: Vec3;
    /** about Y, 0x10000 a turn, after it's moved: a part repeated round a body */
    readonly turn?: number;
    /** the motion it plays, drawn as it starts */
    readonly motion?: Motion;
}

/** Where a point of an object's root is as a motion starts: what the game hangs from the body. */
export function startPoint(mem: Memory, root: number, motion: Motion, p: Vec3): Vec3 {
    const zxy = (mem.u32(root + OBJECT.evalflags) & NJD_EVAL.zxy) !== 0;
    return apply(poseMatrix(startingPoses(motion)(poseOf(mem, root)), zxy), p);
}

/** The faces the game draws for an object (draw/tree.c): the root, its siblings and all their
 * children, but a hidden node's model and the children of a node that breaks off. One that plays a
 * motion (draw/action.c) takes each node's pose from it, turns every node as the root does, and
 * leaves a node the motion skips where it is. */
export function drawnFaces(mem: Memory, root: number, { at = ZERO, turn = 0, motion }: Drawn = {}): Face[] {
    const out: Face[] = [];
    let nodes = 0;
    const moved = motion && startingPoses(motion);
    const rootZxy = (mem.u32(root + OBJECT.evalflags) & NJD_EVAL.zxy) !== 0;
    const place = (node: number, flags: number): Matrix => {
        const own = poseOf(mem, node);
        if (!moved) return poseMatrix(drawnPose(own, flags), (flags & NJD_EVAL.zxy) !== 0);
        return flags & NJD_EVAL.skip ? poseMatrix(own, (flags & NJD_EVAL.zxy) !== 0) : poseMatrix(moved(own), rootZxy);
    };
    const draw = (first: number, parent: Matrix, depth: number) => {
        for (let node = first; node !== 0; node = mem.u32(node + OBJECT.sibling)) {
            if (depth > MAX_DEPTH || ++nodes > MAX_NODES) throw new Error(`a model tree that loops at 0x${node.toString(16)}`);
            const flags = mem.u32(node + OBJECT.evalflags);
            const m = multiply(parent, place(node, flags));
            const model = mem.u32(node + OBJECT.model);
            if (model !== 0 && !(flags & NJD_EVAL.hide)) for (const f of modelFaces(mem, model, m)) out.push(f);
            if (moved || !(flags & NJD_EVAL.break)) draw(mem.u32(node + OBJECT.child), m, depth + 1);
        }
    };
    draw(root, multiply(rotateY(turn), translate(at.x, at.y, at.z)), 0);
    return out;
}
