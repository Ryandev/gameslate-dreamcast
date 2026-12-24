import type { Vec3 } from '../ninja.js';

/* Hand-made Ninja models in hand-made RAM, for tests: no game data. */

export const MESH = { tri: 0x0000, quad: 0x4000, ngon: 0x8000, strip: 0xc000 } as const;
/* a meshset's material id, in type_matId's low bits: any but 0, so a test sees it masked off */
const MATERIAL = 0x0123;
const TRIMESH_END = 0x8000;
/* NJS_MATERIAL's size, and where its flags are */
const MATERIAL_BYTES = 20;
const MATERIAL_FLAGS = 16;
export const EVAL = { unitPos: 1, unitAng: 2, unitScl: 4, hide: 8, break: 0x10, zxy: 0x20, skip: 0x40 } as const;

const PHYSICAL = 0x1fffffff;

/** RAM being written from `origin` up, each piece placed after the last. */
export class FakeRam {
    private readonly buf: Uint8Array;
    private readonly view: DataView;
    private next = 0;
    constructor(
        readonly origin: number,
        bytes = 0x10000,
    ) {
        this.buf = new Uint8Array(bytes);
        this.view = new DataView(this.buf.buffer);
    }
    get data(): Uint8Array {
        return this.buf.slice(0, Math.max(this.next, 4));
    }
    /** moves on to an address, for what the code finds by it */
    skipTo(address: number): void {
        const at = (address & PHYSICAL) - (this.origin & PHYSICAL);
        if (at < this.next) throw new Error(`0x${address.toString(16)} is already written`);
        this.next = at;
    }
    /** room for n bytes, 4-aligned: its address */
    alloc(n: number): number {
        const at = this.next;
        this.next += (n + 3) & ~3;
        return this.origin + at;
    }
    private at = (address: number) => address - this.origin;
    u16 = (a: number, v: number) => this.view.setUint16(this.at(a), v, true);
    s16 = (a: number, v: number) => this.view.setInt16(this.at(a), v, true);
    u32 = (a: number, v: number) => this.view.setUint32(this.at(a), v >>> 0, true);
    s32 = (a: number, v: number) => this.view.setInt32(this.at(a), v, true);
    f32 = (a: number, v: number) => this.view.setFloat32(this.at(a), v, true);

    /** an NJS_MODEL: its points and meshsets, each a kind and its polygons' indices (a strip's
     * or N-gon's polygon written with its count first, and NJD_TRIMESH_END where `reversed`
     * says so for that polygon); and its materials, by their flags, where it has any */
    model(
        points: readonly Vec3[],
        meshsets: ReadonlyArray<{ kind: number; material?: number; polys: ReadonlyArray<readonly number[]>; reversed?: readonly boolean[] }>,
        materials: readonly number[] = [],
    ): number {
        const pts = this.alloc(points.length * 12);
        points.forEach((p, i) => [p.x, p.y, p.z].forEach((v, k) => this.f32(pts + i * 12 + k * 4, v)));
        const sets = this.alloc(meshsets.length * 24);
        meshsets.forEach((s, i) => {
            const counted = s.kind === MESH.ngon || s.kind === MESH.strip;
            const words = s.polys.flatMap((p, k) =>
                counted ? [p.length | (s.reversed?.[k] ? TRIMESH_END : 0), ...p] : [...p],
            );
            const meshes = this.alloc(words.length * 2);
            words.forEach((w, k) => this.u16(meshes + k * 2, w));
            this.u16(sets + i * 24, s.kind | (s.material ?? MATERIAL));
            this.u16(sets + i * 24 + 2, s.polys.length);
            this.u32(sets + i * 24 + 4, meshes);
        });
        const mats = materials.length ? this.alloc(materials.length * MATERIAL_BYTES) : 0;
        materials.forEach((flags, i) => this.u32(mats + i * MATERIAL_BYTES + MATERIAL_FLAGS, flags));
        const model = this.alloc(40);
        this.u32(model, pts);
        this.s32(model + 8, points.length);
        this.u32(model + 12, sets);
        this.u32(model + 16, mats);
        this.u16(model + 20, meshsets.length);
        return model;
    }

    /** a flat square of side 2 facing -z (a picture's yaw 180), as two triangles sharing no
     * corner: its material's flags, colour and texture, and each corner's uvs (256 a texture) */
    square(look: { flags: number; argb: number; texture: number; normals?: readonly Vec3[]; uvs?: ReadonlyArray<readonly [number, number]> }): number {
        const points = [
            { x: -1, y: -1, z: 0 },
            { x: 1, y: -1, z: 0 },
            { x: -1, y: 1, z: 0 },
            { x: 1, y: 1, z: 0 },
        ];
        const model = this.model(points, [{ kind: MESH.tri, material: 0, polys: [[0, 2, 1], [1, 2, 3]] }], [look.flags]);
        const read = new DataView(this.buf.buffer);
        const mats = read.getUint32(this.at(model + 16), true);
        this.u32(mats, look.argb);
        this.u32(mats + 12, look.texture);
        if (look.normals) {
            const at = this.alloc(look.normals.length * 12);
            look.normals.forEach((n, i) => [n.x, n.y, n.z].forEach((v, k) => this.f32(at + i * 12 + k * 4, v)));
            this.u32(model + 4, at);
        }
        if (look.uvs) {
            const at = this.alloc(look.uvs.length * 4);
            look.uvs.forEach(([u, v], i) => {
                this.s16(at + i * 4, u);
                this.s16(at + i * 4 + 2, v);
            });
            this.u32(read.getUint32(this.at(model + 12), true) + 20, at);
        }
        return model;
    }

    /** an NJS_OBJECT */
    object(o: { model?: number; flags?: number; pos?: Vec3; ang?: Vec3; scl?: Vec3; child?: number; sibling?: number }): number {
        const n = this.alloc(52);
        this.u32(n, o.flags ?? EVAL.unitPos | EVAL.unitAng | EVAL.unitScl);
        this.u32(n + 4, o.model ?? 0);
        const pos = o.pos ?? { x: 0, y: 0, z: 0 };
        const ang = o.ang ?? { x: 0, y: 0, z: 0 };
        const scl = o.scl ?? { x: 1, y: 1, z: 1 };
        [pos.x, pos.y, pos.z].forEach((v, k) => this.f32(n + 8 + k * 4, v));
        [ang.x, ang.y, ang.z].forEach((v, k) => this.s32(n + 20 + k * 4, v));
        [scl.x, scl.y, scl.z].forEach((v, k) => this.f32(n + 32 + k * 4, v));
        this.u32(n + 44, o.child ?? 0);
        this.u32(n + 48, o.sibling ?? 0);
        return n;
    }

    /** an NJS_MOTION of positions and angles: each node's first key of each (none where it has no
     * keys), then a second key a frame on that moves it away */
    motion(nodes: ReadonlyArray<{ pos?: Vec3; ang?: Vec3 }>): number {
        const keys = (v: Vec3 | undefined, write: (a: number, n: number) => void): number => {
            if (!v) return 0;
            const at = this.alloc(32);
            [v.x, v.y, v.z].forEach((n, k) => {
                write(at + 4 + k * 4, n);
                write(at + 20 + k * 4, n + 1000);
            });
            this.u32(at + 16, 1);
            return at;
        };
        const lists = nodes.map(n => [keys(n.pos, this.f32), keys(n.ang, this.s32)] as const);
        const records = this.alloc(nodes.length * 16);
        lists.forEach((l, i) =>
            l.forEach((at, k) => {
                this.u32(records + i * 16 + k * 4, at);
                this.u32(records + i * 16 + 8 + k * 4, at === 0 ? 0 : 2);
            }),
        );
        const motion = this.alloc(12);
        this.u32(motion, records);
        this.u32(motion + 4, 2);
        this.u16(motion + 8, 3);
        this.u16(motion + 10, 2);
        return motion;
    }

    /** a flat square floor of side `size` at height y, centred on (x, z), as one quad facing up */
    floor(x: number, z: number, size: number, y: number): number {
        const h = size / 2;
        return this.model(
            [
                { x: x - h, y, z: z - h },
                { x: x + h, y, z: z - h },
                { x: x - h, y, z: z + h },
                { x: x + h, y, z: z + h },
            ],
            [{ kind: MESH.quad, polys: [[0, 2, 1, 3]] }],
        );
    }
}

/** PRS of only literal bytes: every item a 1 bit and its byte, then the end (bits 0 1, word 0). */
export function prsLiterals(data: Uint8Array): Uint8Array {
    const out: number[] = [];
    let controlAt = -1;
    let used = 8;
    const bit = (b: number) => {
        if (used === 8) {
            controlAt = out.push(0) - 1;
            used = 0;
        }
        out[controlAt] = (out[controlAt] ?? 0) | (b << used++);
    };
    for (const b of data) {
        bit(1);
        out.push(b);
    }
    bit(0);
    bit(1);
    out.push(0, 0);
    return Uint8Array.from(out);
}
