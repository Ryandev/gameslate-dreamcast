import { describe, expect, it } from 'vitest';
import { FakeRam, MESH } from '../../../dreamcast/fixtures/fake-ninja.js';
import { memoryOf } from '../../../dreamcast/memory.js';
import { collisionTriangles, NJD_FLAG, type Vec3 } from '../../../dreamcast/ninja.js';
import { SA_SURFACE } from '../lands.js';
import { drawnSurfaces, PER_CORNER, type Surface } from './faces.js';
import { LIGHT_STEPS, type Light } from './light.js';

/* hand-made land of one entry; the light goes straight down */
const LIGHT: Light = { direction: { x: 0, y: -1, z: 0 }, colours: new Uint8Array(LIGHT_STEPS * 6), shiny: new Uint8Array(LIGHT_STEPS * 6) };
/* the decomp's model.src names the bit; written out, so a wrong one in the code shows */
const IGNORE_SPECULAR = 0x00080000;

function landOf(make: (ram: FakeRam) => number, { flags = SA_SURFACE.drawn, pos, ang }: { flags?: number; pos?: Vec3; ang?: Vec3 } = {}) {
    const ram = new FakeRam(0x8c900000);
    const object = ram.object({ model: make(ram), ...(pos ? { pos } : {}), ...(ang ? { ang } : {}) });
    const entry = ram.alloc(36);
    ram.u32(entry + 24, object);
    ram.u32(entry + 32, flags);
    const table = ram.alloc(36);
    ram.s16(table, 1);
    ram.u32(table + 12, entry);
    const mem = memoryOf([{ name: 'land', origin: 0x8c900000, data: ram.data }]);
    return { surfaces: drawnSurfaces(mem, table, LIGHT), object, mem };
}
const corners = (s: Surface | undefined): number[][] => Array.from({ length: (s?.corners.length ?? 0) / PER_CORNER }, (_, i) => [...(s?.corners.subarray(i * PER_CORNER, (i + 1) * PER_CORNER) ?? [])]);
const triangles = (surfaces: readonly Surface[]) => {
    const all = surfaces.flatMap(corners).map(c => c.slice(0, 3).join());
    return Array.from({ length: all.length / 3 }, (_, i) => all.slice(i * 3, i * 3 + 3).sort().join(' ')).sort();
};
const p = (x: number, z: number): Vec3 => ({ x, y: 5, z });
const POINTS = [p(0, 0), p(10, 0), p(0, 10), p(10, 10), p(0, 20), p(10, 20)];

describe('drawnSurfaces', () => {
    it.each([
        ['a quad', { kind: MESH.quad, polys: [[0, 2, 1, 3]] }],
        ['a strip', { kind: MESH.strip, polys: [[0, 2, 1, 3]] }],
        ['a strip turned round', { kind: MESH.strip, polys: [[1, 3, 0, 2]], reversed: [true] }],
        ['triangles', { kind: MESH.tri, polys: [[0, 2, 1], [2, 4, 3]] }],
    ])('SA-37: has the faces of %s that the outline has', (_, set) => {
        const { surfaces, object, mem } = landOf(ram => ram.model(POINTS, [set]));
        const outline = collisionTriangles(mem, object).filter(([a, b, c]) => (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z) > 0);
        expect(outline.length).toBeGreaterThan(0);
        expect(triangles(surfaces)).toEqual(outline.map(t => t.map(v => [v.x, v.y, v.z].join()).sort().join(' ')).sort());
    });

    it('SA-37: leaves out a face that looks down, but for a material drawn on both sides, and land the game never draws', () => {
        const down = { kind: MESH.tri, material: 0, polys: [[0, 1, 2]] };
        expect(landOf(ram => ram.model(POINTS, [down], [0])).surfaces).toEqual([]);
        expect(landOf(ram => ram.model(POINTS, [down], [NJD_FLAG.doubleSide])).surfaces).toHaveLength(1);
        expect(landOf(ram => ram.model(POINTS, [{ ...down, polys: [[0, 2, 1]] }], [0]), { flags: SA_SURFACE.solid }).surfaces).toEqual([]);
    });

    it('SA-36: gives each corner its place, its light and its own spot on the texture, turned with its object', () => {
        const uvs = [[0, 0], [256, 0], [0, 512], [64, 64], [128, 0], [0, 128]] as const;
        const [near, far] = [{ x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -1 }];
        /* a square stood on edge, laid flat by its object's quarter turn */
        const { surfaces } = landOf(ram => ram.square({ flags: NJD_FLAG.doubleSide, argb: 0x80ffffff, texture: 3, uvs, normals: [near, near, near, far] }), { pos: { x: 100, y: 7, z: 50 }, ang: { x: 0x4000, y: 0, z: 0 } });
        expect(surfaces).toHaveLength(1);
        expect(surfaces[0]).toMatchObject({ texture: 3, alpha: 0x80, flags: NJD_FLAG.doubleSide });
        const all = corners(surfaces[0]);
        expect(all.map(c => c.slice(4))).toEqual(uvs.map(([u, v]) => [u / 256, v / 256]));
        for (const [x = 0, y = 0, z = 0] of all) {
            expect(Math.abs(x - 100)).toBeCloseTo(1);
            expect(y).toBeCloseTo(7);
            expect(Math.abs(z - 50)).toBeCloseTo(1);
        }
        /* its points 0, 2, 1 and 1, 2, 3: the last alone looks the other way */
        const light = all.map(c => Math.round(c[3] ?? 0));
        expect(new Set(light.slice(0, 5)).size).toBe(1);
        expect(light.slice(4).sort((a, b) => a - b)).toEqual([0, LIGHT_STEPS - 1]);
    });

    it.each([
        ['a specular colour', 0xff112233, 0, true],
        ['one its flags ignore', 0xff112233, IGNORE_SPECULAR, false],
        ['none', 0, 0, false],
    ])('SA-38: a model whose first material has %s', (_, specular, flags, shines) => {
        const { surfaces } = landOf(ram => {
            const model = ram.model(POINTS, [{ kind: MESH.quad, material: 0, polys: [[0, 2, 1, 3]] }], [flags]);
            ram.u32(new DataView(ram.data.buffer).getUint32(model + 16 - ram.origin, true) + 4, specular);
            return model;
        });
        expect(surfaces[0]?.colours).toBe(shines ? LIGHT.shiny : LIGHT.colours);
    });
});
