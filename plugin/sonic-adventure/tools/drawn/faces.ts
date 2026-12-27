import type { Memory } from '../../../dreamcast/memory.js';
import { apply, multiply, IDENTITY, rotateX, rotateY, rotateZ, NJD_FLAG } from '../../../dreamcast/ninja.js';
import { SA_SURFACE } from '../lands.js';
import { lightStep, type Light } from './light.js';

/*
 * The land as the game draws it, for the painter: each drawn entry's own model (world.c's
 * world_land_draw_visible: its object's position and turn, no children, no scale) as flat lists of
 * corners. Layouts are ninja.ts's, whose own reader makes an object a corner: too slow in the sandbox
 * for a whole act. The way faces wind and strips turn is ninja.ts's too.
 */
export interface Surface {
    /** x, y, z, its entry in the light's colours, u, v: six numbers a corner, three corners a triangle */
    readonly corners: Float32Array;
    readonly texture: number;
    /** NJD_FLAG's bits */
    readonly flags: number;
    /** the material's, 0 to 255: the one part of its colour the game draws */
    readonly alpha: number;
    /** the light's colours for it (light.ts), six bytes an entry */
    readonly colours: Uint8Array;
}
export const PER_CORNER = 6;

const TABLE_ENTRIES = 12;
const ENTRY_BYTES = 36;
const LAND_NO_MODEL = 405;

export function drawnSurfaces(mem: Memory, table: number, light: Light): Surface[] {
    const entries = mem.u32(table + TABLE_ENTRIES);
    const out: Surface[] = [];
    for (let i = 0; i < mem.s16(table); i++) {
        const entry = entries + i * ENTRY_BYTES;
        const object = mem.u32(entry + 24);
        if (!object || !(mem.u32(entry + 32) & SA_SURFACE.drawn)) continue;
        const model = mem.u32(object + 4);
        if (model !== 0 && model !== LAND_NO_MODEL) modelSurfaces(mem, object, model, light, out);
    }
    return out;
}

function modelSurfaces(mem: Memory, object: number, model: number, light: Light, out: Surface[]): void {
    const pos = [8, 12, 16].map(o => mem.f32(object + o));
    const turn = [rotateZ(mem.s32(object + 28)), rotateY(mem.s32(object + 24)), rotateX(mem.s32(object + 20))].reduce(multiply, IDENTITY);
    const count = mem.s32(model + 8);
    const pointsAt = mem.u32(model);
    const normalsAt = mem.u32(model + 4);
    const read = (at: number) => apply(turn, { x: mem.f32(at), y: mem.f32(at + 4), z: mem.f32(at + 8) });
    const points = new Float32Array(count * 4);
    for (let p = 0; p < count; p++) {
        const { x, y, z } = read(pointsAt + p * 12);
        points.set([x + (pos[0] ?? 0), y + (pos[1] ?? 0), z + (pos[2] ?? 0), normalsAt ? lightStep(read(normalsAt + p * 12), light) : 0], p * 4);
    }
    const mats = mem.u32(model + 16);
    /* the whole model shines, or doesn't, by its first meshset's material */
    const first = mats + (mem.u16(mem.u32(model + 12)) & 0x3fff) * 20;
    const shines = mats !== 0 && !(mem.u32(first + 16) & NJD_FLAG.ignoreSpecular) && mem.u32(first + 4) !== 0;
    for (let s = 0; s < mem.u16(model + 20); s++) {
        const meshset = mem.u32(model + 12) + s * 24;
        const kind = mem.u16(meshset);
        const mat = mats + (kind & 0x3fff) * 20;
        const flags = mats ? mem.u32(mat + 16) : 0;
        const corners = meshCorners(mem, meshset, kind & 0xc000, points, (flags & NJD_FLAG.doubleSide) !== 0);
        if (corners.length) out.push({ corners, texture: mats ? mem.u32(mat + 12) & 0x3fffffff : 0, flags, alpha: mats ? mem.u32(mat) >>> 24 : 255, colours: shines ? light.shiny : light.colours });
    }
}

/** A meshset's triangles that face up, or lie level enough either way where both sides are drawn. */
function meshCorners(mem: Memory, meshset: number, kind: number, points: Float32Array, both: boolean): Float32Array {
    const uvs = mem.u32(meshset + 20);
    let at = mem.u32(meshset + 4);
    let nth = 0;
    const kept: number[] = [];
    const put = (p: number, n: number): void => {
        const o = p * 4;
        kept.push(points[o] ?? 0, points[o + 1] ?? 0, points[o + 2] ?? 0, points[o + 3] ?? 0, uvs ? mem.s16(uvs + n * 4) / 256 : 0, uvs ? mem.s16(uvs + n * 4 + 2) / 256 : 0);
    };
    const triangle = (a: number, an: number, b: number, bn: number, c: number, cn: number): void => {
        const [ax, az, bx, bz, cx, cz] = [points[a * 4] ?? 0, points[a * 4 + 2] ?? 0, points[b * 4] ?? 0, points[b * 4 + 2] ?? 0, points[c * 4] ?? 0, points[c * 4 + 2] ?? 0];
        /* the normal's height: its front is the side (b - a) x (c - a) points to */
        const up = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
        if (up === 0 || (up < 0 && !both)) return;
        put(a, an);
        put(b, bn);
        put(c, cn);
    };
    const next = (): number => {
        const p = mem.s16(at);
        at += 2;
        return p;
    };
    for (let m = 0; m < mem.u16(meshset + 2); m++) {
        const corners = kind === 0 ? 3 : kind === 0x4000 ? 4 : 0;
        const head = corners ? 0 : mem.u16(at);
        if (!corners) at += 2;
        const n = corners || head & 0x7fff;
        const run = Array.from({ length: n }, next);
        for (let k = 2; k < n; k++) {
            const [p, q, r] = [run[k - 2] ?? 0, run[k - 1] ?? 0, run[k] ?? 0];
            const odd = (k + (head & 0x8000 ? 1 : 0)) % 2 === 1;
            if (odd) triangle(p, nth + k - 2, r, nth + k, q, nth + k - 1);
            else triangle(p, nth + k - 2, q, nth + k - 1, r, nth + k);
        }
        nth += n;
    }
    return Float32Array.from(kept);
}
