import { describe, expect, it } from 'vitest';
import type { Triangle } from '../../../dreamcast/ninja.js';
import { PER_CORNER, type Surface } from './faces.js';
import { LIGHT_STEPS } from './light.js';
import { paintFloor, REACH, type Floor } from './painter.js';
import { BLANK, type TextureSource } from './textures.js';
import { NJD_FLAG } from '../../../dreamcast/ninja.js';

/* a hand-made square: 1 unit is 1 pixel, so the picture can be read off */
const FRAME = { scale: 1, tx: 0, ty: 0 };
const SIDE = 200;
const square = (from: number, to: number, y: number): Triangle[] => {
    const p = (x: number, z: number) => ({ x, y, z });
    return [
        [p(from, from), p(from, to), p(to, from)],
        [p(to, from), p(from, to), p(to, to)],
    ];
};
type Colour = readonly [number, number, number];
/* the ground takes the light's colour: one colour in every entry, with nothing added */
const surface = (tris: readonly Triangle[], rgb: Colour, more: Partial<Surface> = {}): Surface => ({
    corners: Float32Array.from(tris.flatMap(t => t.flatMap(({ x, y, z }) => Object.assign(Array.from({ length: PER_CORNER }, () => 0), [x, y, z, 1])))),
    texture: 0,
    flags: 0,
    alpha: 255,
    colours: Uint8Array.from({ length: LIGHT_STEPS * 6 }, (_, i) => rgb[i % 6] ?? 0),
    ...more,
});
const GREEN: Colour = [0, 180, 0];
const RED: Colour = [180, 0, 0];
const paint = (floor: Partial<Floor>, surfaces: readonly Surface[], textures: TextureSource = BLANK) => {
    const { pixels } = paintFloor(FRAME, 1, SIDE, SIDE, { ground: square(50, 150, 0), roofs: [], water: [], from: -Infinity, whole: true, ...floor }, surfaces, textures);
    return (x: number, y: number) => [...pixels.subarray((y * SIDE + x) * 4, (y * SIDE + x) * 4 + 4)];
};

describe('paintFloor', () => {
    it("SA-37: paints exactly the outline's ground, and no more than REACH past it, dark", () => {
        const at = paint({}, [surface(square(0, SIDE, 0), GREEN)]);
        expect(at(50, 100)[1]).toBeGreaterThan(80);
        expect(at(149, 100)[1]).toBeGreaterThan(80);
        expect(at(49, 100)[3]).toBe(255);
        expect(at(49, 100)[1]).toBeLessThan(at(50, 100)[1] ?? 0);
        expect(at(50 - REACH - 1, 100)).toEqual([0, 0, 0, 0]);
    });

    it('SA-37: paints the ground under a solid roof, and the roof only past that ground', () => {
        const at = paint({ ground: square(50, 100, 0), roofs: square(50, 150, 200) }, [surface(square(0, SIDE, 200), RED), surface(square(0, SIDE, 0), GREEN)]);
        expect(at(75, 75).slice(0, 2)).toEqual([0, expect.any(Number)]);
        expect(at(75, 75)[1]).toBeGreaterThan(60);
        expect(at(140, 140)[0]).toBeGreaterThan(80);
        expect(at(140, 140)[1]).toBe(0);
        /* the ground of a floor below doesn't take its place */
        const upper = paint({ ground: square(50, 100, 0), roofs: square(50, 150, 200), from: 100 }, [surface(square(0, SIDE, 200), RED), surface(square(0, SIDE, 0), GREEN)]);
        expect(upper(75, 75)[0]).toBeGreaterThan(80);
        expect(upper(75, 75)[1]).toBe(0);
    });

    it('SA-37: cuts away a roof over the ground', () => {
        const at = paint({}, [surface(square(0, SIDE, 40), RED), surface(square(0, SIDE, 0), GREEN)]);
        expect(at(100, 100)[0]).toBe(0);
        expect(at(100, 100)[1]).toBeGreaterThan(80);
        /* and where ground at the roof's own height is a few pixels away */
        const beside = paint({ ground: [...square(50, 101, 0), ...square(103, 150, 40)] }, [surface(square(0, SIDE, 40), RED), surface(square(0, SIDE, 0), GREEN)]);
        expect(beside(99, 99)[0]).toBe(0);
        expect(beside(106, 106)[0]).toBeGreaterThan(80);
    });

    it("SA-37: darkens the ground of a floor below, and leaves no hole where nothing is drawn", () => {
        const ground = [...square(50, 100, 100), ...square(101, 150, 0)];
        const at = paint({ ground, from: 50 }, [surface(square(0, SIDE, 100), GREEN), surface(square(0, SIDE, 0), GREEN)]);
        expect(at(140, 140)[1]).toBeLessThan((at(75, 75)[1] ?? 0) * 0.6);
        expect(paint({}, [])(100, 100)[3]).toBe(255);
    });

    it("SA-37: keeps the margin small on a small map, and water with no ground under it calm", () => {
        const wide = { scale: 10, tx: 0, ty: 0 };
        const { pixels } = paintFloor(wide, 1, SIDE, SIDE, { ground: square(5, 15, 0), roofs: [], water: [], from: -Infinity, whole: true }, [surface(square(0, 20, 0), GREEN)], BLANK);
        expect(pixels[(100 * SIDE + 49) * 4 + 3]).toBe(255);
        expect(pixels[(100 * SIDE + 40) * 4 + 3]).toBe(0);
        const at = paint({ water: square(0, SIDE, 1) }, [surface(square(0, SIDE, 1), RED)]);
        const [red = 0, , blue = 0] = at(20, 100);
        expect(blue).toBeGreaterThan(red);
    });

    it('SA-37: water comes right up to the shore, and a pool on a floor below is darker with it', () => {
        const faces = [surface(square(0, SIDE, 100), GREEN), surface(square(0, SIDE, 0), RED)];
        for (const y of [100, 2]) {
            const at = paint({ ground: square(50, 150, y), water: square(0, SIDE, 0) }, faces);
            expect(at(49, 100), `ground at ${y}`).toEqual(at(20, 100));
        }
        const pool = (from: number) => paint({ ground: square(50, 100, 100), water: square(100, 150, 0), from, whole: false }, [])(140, 140)[2] ?? 0;
        expect(pool(50)).toBeLessThan(pool(-Infinity) * 0.6);
    });

    it('SA-38: raises a dark floor and holds back a bright one, the lighter ground still the lighter', () => {
        const half = (dark: Colour, light: Colour) => {
            const at = paint({}, [surface(square(0, 100, 0), dark), surface(square(100, SIDE, 0), light)]);
            return [at(75, 75)[1] ?? 0, at(125, 125)[1] ?? 0] as const;
        };
        const [low, high] = half([0, 30, 0], [0, 60, 0]);
        expect(low).toBeGreaterThan(45);
        /* strong colours on a dark floor: the lighter one still the lighter, none past what a pixel holds */
        const deep = [120, 160, 200, 220, 255].map(red => paint({}, [surface(square(0, 145, 0), [20, 20, 20]), surface([...square(145, SIDE, 1)], [red, 0, 0])])(148, 148)[0] ?? 0);
        expect(deep).toEqual([...deep].sort((a, b) => a - b));
        expect(deep[0]).toBeGreaterThan(80);
        expect(high).toBeGreaterThan(low);
        const [mid, bright] = half([0, 200, 0], [0, 255, 0]);
        expect(bright).toBeLessThan(200);
        expect(bright).toBeGreaterThan(mid);
    });

    it('SA-38: a point takes its entry in the light, with what the light adds only on a texture', () => {
        const colours = new Uint8Array(LIGHT_STEPS * 6);
        colours.set([0, 200, 0, 90, 0, 0], 7 * 6);
        const lit = (flags: number) => {
            const one = surface(square(0, SIDE, 0), RED, { colours, flags });
            for (let i = 3; i < one.corners.length; i += PER_CORNER) one.corners[i] = 7;
            return paint({}, [one])(100, 100);
        };
        expect(lit(0)[0]).toBe(0);
        expect(lit(0)[1]).toBeGreaterThan(80);
        expect(lit(NJD_FLAG.texture)[0]).toBeGreaterThan(30);
        /* one the game doesn't light is its texture's own colour: white here */
        const [r = 0, g = 1] = lit(NJD_FLAG.texture | NJD_FLAG.ignoreLight);
        expect(r).toBe(g);
    });

    it('SA-38: draws a wholly black texture as bare ground, and never tints it from a floor with no light', () => {
        const black: TextureSource = { side: () => 4, at: () => ({ side: 4, pixels: new Uint8Array(64).map((_, i) => (i % 4 === 3 ? 255 : 0)), black: true }) };
        const bare = paint({}, [])(100, 100);
        expect(paint({}, [surface(square(0, SIDE, 0), GREEN, { flags: NJD_FLAG.texture })], black)(100, 100)).toEqual(bare);
        /* a floor of its own colour but too dark to go by: bare ground beside it stays grey */
        const [r = 0, , b = 0] = paint({}, [surface(square(0, 100, 0), [0, 0, 40])])(125, 125);
        expect(b).toBe(r);
        const [r2 = 0, , b2 = 0] = paint({}, [surface(square(0, 100, 0), [0, 0, 250])])(125, 125);
        expect(b2).toBeGreaterThan(r2);
    });
});
