import { describe, expect, it } from 'vitest';
import { NJD_FLAG, type Face, type Material, type Vec3 } from './ninja.js';
import type { RgbaImage } from './pvr.js';
import { renderStill, texelIndex } from './still.js';

/* hand-made squares: no game data */
const SIZE = { side: 16, margin: 2 };
const FRONT = { yaw: 0, pitch: 0 };
const PLAIN: Material = { rgba: [255, 255, 255, 255], texture: 0, flags: NJD_FLAG.ignoreLight };
const tint = (r: number, g: number, b: number, a = 255, flags = 0): Material => ({ rgba: [r, g, b, a], texture: 0, flags: NJD_FLAG.ignoreLight | flags });

/** A square of half side h at depth z, facing the viewer (+z), its uvs the texture upright. */
function square(material: Material, { h = 1, z = 0, x = 0, away = false, normal }: { h?: number; z?: number; x?: number; away?: boolean; normal?: Vec3 } = {}): Face[] {
    const corner = (cx: number, cy: number) => ({ pos: { x: x + cx * h, y: cy * h, z }, normal, u: (cx + 1) / 2, v: (1 - cy) / 2 });
    const [a, b, c, d] = [corner(-1, -1), corner(1, -1), corner(-1, 1), corner(1, 1)];
    return away ? [{ corners: [a, c, b], material }, { corners: [b, c, d], material }] : [{ corners: [a, b, c], material }, { corners: [b, d, c], material }];
}
const none = (): RgbaImage => {
    throw new Error('no texture asked for');
};
const pixel = (image: RgbaImage, x: number, y: number) => [...image.pixels.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 4)];
/* red, green / blue, white */
const FOUR: RgbaImage = { width: 2, height: 2, pixels: Uint8Array.from([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]) };

describe('renderStill', () => {
    it('frames the model whole inside its margin, on a clear ground', () => {
        const image = renderStill(square(PLAIN), none, FRONT, SIZE);
        expect([image.width, image.height]).toEqual([16, 16]);
        const drawn = Array.from({ length: 256 }, (_, i) => i).filter(i => (image.pixels[i * 4 + 3] ?? 0) > 0);
        expect([Math.min(...drawn.map(i => i % 16)), Math.max(...drawn.map(i => i % 16))]).toEqual([2, 13]);
        expect([Math.min(...drawn.map(i => i >> 4)), Math.max(...drawn.map(i => i >> 4))]).toEqual([2, 13]);
        expect(pixel(image, 8, 8)).toEqual([255, 255, 255, 255]);
    });

    it('draws its texture upright by the uvs, over the material', () => {
        const image = renderStill(square({ ...tint(255, 255, 255), flags: PLAIN.flags | NJD_FLAG.texture }), () => FOUR, FRONT, SIZE);
        expect([pixel(image, 4, 4), pixel(image, 11, 4), pixel(image, 4, 11), pixel(image, 11, 11)]).toEqual([[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [255, 255, 255, 255]]);
    });

    it('places a reflection by the normal, not the uvs', () => {
        const env = { ...tint(255, 255, 255), flags: PLAIN.flags | NJD_FLAG.texture | NJD_FLAG.env };
        const down = square(env, { normal: { x: 0.5, y: -0.5, z: 0.5 } });
        expect(pixel(renderStill(down, () => FOUR, FRONT, SIZE), 4, 4)).toEqual([255, 255, 255, 255]);
        const up = square(env, { normal: { x: -0.5, y: 0.5, z: 0.5 } });
        expect(pixel(renderStill(up, () => FOUR, FRONT, SIZE), 11, 11)).toEqual([255, 0, 0, 255]);
    });

    it('draws the nearer face whichever comes first', () => {
        const near = square(tint(255, 0, 0), { h: 0.5, z: 1 });
        const far = square(tint(0, 0, 255));
        for (const faces of [[...near, ...far], [...far, ...near]]) {
            const image = renderStill(faces, none, FRONT, SIZE);
            expect([pixel(image, 8, 8), pixel(image, 3, 3)]).toEqual([[255, 0, 0, 255], [0, 0, 255, 255]]);
        }
    });

    it('lays a see-through face over what is behind it, and none over what is before it', () => {
        const glass = square(tint(255, 0, 0, 128, NJD_FLAG.alpha), { z: 1 });
        const over = pixel(renderStill([...glass, ...square(tint(0, 0, 255), { h: 0.5 })], none, FRONT, SIZE), 8, 8);
        expect(over[0]).toBeCloseTo(128, -1);
        expect(over[2]).toBeCloseTo(127, -1);
        expect(over[3]).toBe(255);
        expect(pixel(renderStill([...glass, ...square(tint(0, 0, 255), { z: 2 })], none, FRONT, SIZE), 8, 8)).toEqual([0, 0, 255, 255]);
    });

    it("leaves out a face's back unless it has two sides", () => {
        expect(() => renderStill(square(PLAIN, { away: true }), none, FRONT, SIZE)).toThrow(/no face to the viewer/);
        const both = renderStill(square(tint(9, 9, 9, 255, NJD_FLAG.doubleSide), { away: true }), none, FRONT, SIZE);
        expect(pixel(both, 8, 8)).toEqual([9, 9, 9, 255]);
    });

    it('turns by its yaw, looks down by its pitch and rolls clockwise', () => {
        /* a marker on the +x side, and one on top */
        const side = [...square(tint(0, 0, 255, 255, NJD_FLAG.doubleSide)), ...square(tint(255, 0, 0, 255, NJD_FLAG.doubleSide), { h: 0.2, x: 0.8, z: 0.1 })];
        const reddest = (view: { yaw: number; pitch: number; roll?: number }) => {
            const image = renderStill(side, none, view, SIZE);
            const at = Array.from({ length: 256 }, (_, i) => i).filter(i => (image.pixels[i * 4] ?? 0) > 200);
            return [at.reduce((n, i) => n + (i % 16), 0) / at.length > 8 ? 'right' : 'left', at.reduce((n, i) => n + (i >> 4), 0) / at.length];
        };
        expect(reddest(FRONT)[0]).toBe('right');
        expect(reddest({ yaw: 0, pitch: 0, roll: 180 })[0]).toBe('left');
        expect(reddest({ yaw: 0, pitch: 0, roll: 90 })[1]).toBeGreaterThan(10);
        const floor: Face[] = square(PLAIN).map(f => ({ ...f, corners: [f.corners[0], f.corners[1], f.corners[2]].map(c => ({ ...c, pos: { x: c.pos.x, y: 0, z: -c.pos.y } })) as unknown as Face['corners'] }));
        expect(() => renderStill(floor, none, { yaw: 0, pitch: -30 }, SIZE)).toThrow(/no face/);
        expect(pixel(renderStill(floor, none, { yaw: 0, pitch: 90 }, SIZE), 8, 8)).toEqual([255, 255, 255, 255]);
    });

    it('lights a face turned to the light more than one turned from it', () => {
        const lit = { ...PLAIN, flags: 0, rgba: [150, 150, 150, 255] as const };
        const shade = (normal: Vec3) => pixel(renderStill(square(lit, { normal }), none, FRONT, SIZE), 8, 8)[0] ?? 0;
        expect(shade({ x: -1, y: 1, z: 1 })).toBeGreaterThan(shade({ x: 1, y: -1, z: 0.1 }) + 40);
    });
});

describe('texelIndex', () => {
    it.each([
        ['within', 0.3, false, false, 1],
        ['past the end, repeated', 1.3, false, false, 1],
        ['before the start, repeated', -0.1, false, false, 3],
        ['past the end, clamped', 1.3, true, false, 3],
        ['before the start, clamped', -0.6, true, false, 0],
        ['past the end, mirrored', 1.05, false, true, 3],
        ['before the start, mirrored', -0.05, false, true, 0],
    ])('%s', (_, uv, clamp, flip, texel) => {
        expect(texelIndex(uv, 4, clamp, flip)).toBe(texel);
    });
});
