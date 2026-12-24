import { describe, expect, it } from 'vitest';
import { fakePvm } from './fixtures/fake-pvm.js';
import { decodePvr, NJD_TEXFMT, readPvm, twiddledIndex, type PvmTexture } from './pvr.js';

const TWIDDLED = NJD_TEXFMT.TWIDDLED;
/* made-up texels: each position its own value, so a texel read from the wrong place shows */
const byPosition = (x: number, y: number) => (y << 8) | x;

describe('twiddledIndex', () => {
    it("puts the row's bits at the even places and the column's at the odd", () => {
        expect([twiddledIndex(0, 0), twiddledIndex(0, 1), twiddledIndex(1, 0), twiddledIndex(1, 1)]).toEqual([0, 1, 2, 3]);
        expect(twiddledIndex(0, 2)).toBe(4);
        expect(twiddledIndex(2, 0)).toBe(8);
        expect(twiddledIndex(3, 5)).toBe(0b011011);
    });
});

describe('readPvm', () => {
    it('lists the textures by their entries, past a GBIX chunk or none', () => {
        const pvm = fakePvm([
            { name: 'first', format: TWIDDLED | NJD_TEXFMT.RGB_565, size: 4, texel: byPosition, globalIndex: 7 },
            { name: 'second_tex', format: TWIDDLED | NJD_TEXFMT.ARGB_4444, size: 8, texel: byPosition },
        ]);
        const textures = readPvm(pvm);
        expect(textures.map(t => [t.name, t.format, t.width, t.height, t.data.length])).toEqual([
            ['first', 0x101, 4, 4, 32],
            ['second_tex', 0x102, 8, 8, 128],
        ]);
    });

    it.each([
        ['bytes that are no PVM', new Uint8Array(32), /not a PVM/],
        ['a texture cut short', fakePvm([{ name: 'a', format: TWIDDLED, size: 4, texel: byPosition }]).slice(0, -2), /runs past the end/],
        ['a count its header has no room for', (() => {
            const pvm = fakePvm([{ name: 'a', format: TWIDDLED, size: 4, texel: byPosition }]);
            new DataView(pvm.buffer).setUint16(10, 2, true);
            return pvm;
        })(), /2 entries don't fit/],
        ['an entry with no texture', fakePvm([{ name: 'a', format: TWIDDLED, size: 4, texel: byPosition }]).slice(0, 12 + 34), /no PVRT chunk/],
    ])('refuses %s', (_, bytes, error) => {
        expect(() => readPvm(bytes)).toThrow(error);
    });
});

describe('decodePvr', () => {
    const one = (format: number, texel: number) => {
        const [t] = readPvm(fakePvm([{ name: 't', format: TWIDDLED | format, size: 2, texel: () => texel }]));
        if (!t) throw new Error('no texture');
        return [...decodePvr(t).pixels.subarray(0, 4)];
    };

    it.each([
        ['ARGB 1555, opaque', NJD_TEXFMT.ARGB_1555, 0x8000 | (31 << 10) | (16 << 5) | 1, [255, 132, 8, 255]],
        ['ARGB 1555, clear', NJD_TEXFMT.ARGB_1555, 31 << 10, [255, 0, 0, 0]],
        ['RGB 565', NJD_TEXFMT.RGB_565, (31 << 11) | (32 << 5) | 0, [255, 130, 0, 255]],
        ['ARGB 4444', NJD_TEXFMT.ARGB_4444, 0x8f30, [255, 51, 0, 136]],
    ])('reads %s texels', (_, format, texel, rgba) => {
        expect(one(format, texel)).toEqual(rgba);
    });

    it('puts every texel where its column and row say', () => {
        const [t] = readPvm(fakePvm([{ name: 't', format: TWIDDLED | NJD_TEXFMT.ARGB_4444, size: 8, texel: (x, y) => 0xf000 | (x << 4) | y }]));
        if (!t) throw new Error('no texture');
        const image = decodePvr(t);
        for (let y = 0; y < 8; y++)
            for (let x = 0; x < 8; x++) {
                const at = (y * 8 + x) * 4;
                expect([image.pixels[at + 1], image.pixels[at + 2]]).toEqual([x * 17, y * 17]);
            }
    });

    it.each([
        ['a stride texture', 0x0b00 | NJD_TEXFMT.RGB_565, /type 0xb00 isn't read/],
        ['a palette', 0x0500, /type 0x500 isn't read/],
        ['ARGB 8888', TWIDDLED | 0x06, /pixel format 0x6 isn't read/],
    ])('refuses %s', (_, format, error) => {
        const [t] = readPvm(fakePvm([{ name: 't', format, size: 2, texel: () => 0 }]));
        if (!t) throw new Error('no texture');
        expect(() => decodePvr(t)).toThrow(error);
    });

    it('reads a rectangle row by row, wider than it is tall, and refuses one cut short', () => {
        const texels = Uint16Array.from({ length: 8 }, (_, i) => 0xf000 | i);
        const rectangle = { name: 't', format: NJD_TEXFMT.RECTANGLE | NJD_TEXFMT.ARGB_4444, width: 4, height: 2, data: new Uint8Array(texels.buffer) };
        const image = decodePvr(rectangle);
        expect([image.width, image.height]).toEqual([4, 2]);
        expect([...image.pixels].filter((_, i) => i % 4 === 2)).toEqual([0, 17, 34, 51, 68, 85, 102, 119]);
        expect(() => decodePvr({ ...rectangle, data: rectangle.data.subarray(0, 14) })).toThrow();
    });

    it('reads a hand-laid 2×2 in Morton order: the left column first, top to bottom', () => {
        /* RGB 565 texels in storage order: (0,0) red, (0,1) green, (1,0) blue, (1,1) white */
        const data = Uint8Array.of(0x00, 0xf8, 0xe0, 0x07, 0x1f, 0x00, 0xff, 0xff);
        const image = decodePvr({ name: 't', format: TWIDDLED | NJD_TEXFMT.RGB_565, width: 2, height: 2, data });
        expect([...image.pixels]).toEqual([255, 0, 0, 255, 0, 0, 255, 255, 0, 255, 0, 255, 255, 255, 255, 255]);
    });

    it('refuses a twiddled texture that is not square', () => {
        expect(() => decodePvr({ name: 't', format: TWIDDLED, width: 8, height: 4, data: new Uint8Array(64) })).toThrow(/8×4, not square/);
    });

    it('refuses a twiddled side that is no power of two', () => {
        expect(() => decodePvr({ name: 't', format: TWIDDLED, width: 24, height: 24, data: new Uint8Array(24 * 24 * 2) })).toThrow(/side of 24, not a power of two/);
    });

    it('refuses texels too few for the size', () => {
        expect(() => decodePvr({ name: 't', format: TWIDDLED, width: 4, height: 4, data: new Uint8Array(30) })).toThrow(/30 bytes for 4×4/);
    });
});

describe('decodePvr, the full size of a texture with mipmaps or a codebook', () => {
    /* every byte before the full size says red, so a read of a smaller size shows */
    const RED = 0xf800;
    const texture = (format: number, side: number, words: readonly number[], indices: readonly number[] = []): PvmTexture => {
        const data = new Uint8Array(words.length * 2 + indices.length);
        const view = new DataView(data.buffer);
        words.forEach((w, i) => view.setUint16(i * 2, w, true));
        data.set(indices, words.length * 2);
        return { name: 't', format: format | NJD_TEXFMT.RGB_565, width: side, height: side, data };
    };
    /* a texel's green says its column and its blue its row, as RGB 565 */
    const at = (x: number, y: number) => (x << 5) | y;
    const channels = (t: PvmTexture) => {
        const { pixels } = decodePvr(t);
        const texel = (x: number, y: number) => [pixels[(y * t.width + x) * 4], (pixels[(y * t.width + x) * 4 + 1] ?? 0) >> 2, (pixels[(y * t.width + x) * 4 + 2] ?? 0) >> 3];
        return Array.from({ length: t.width * t.width }, (_, i) => texel(i % t.width, Math.floor(i / t.width)));
    };
    const everyTexel = (side: number) => Array.from({ length: side * side }, (_, i) => [0, i % side, Math.floor(i / side)]);
    /** a side's texels in twiddled order */
    const twiddled = (side: number, of: (x: number, y: number) => number) => {
        const out: number[] = [];
        for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) out[twiddledIndex(x, y)] = of(x, y);
        return out;
    };

    it('twiddled: after a texel of padding and every smaller size', () => {
        const smaller = 1 + 1 + 4 + 16;
        expect(channels(texture(NJD_TEXFMT.TWIDDLED_MM, 8, [...Array.from({ length: smaller }, () => RED), ...twiddled(8, at)]))).toEqual(everyTexel(8));
    });

    /* one block a texel pair, each its own: 16 blocks for 8 x 8 */
    const codebook = (blocks: number) => {
        const words = Array.from({ length: blocks * 4 }, () => RED);
        for (let b = 0; b < 16; b++) twiddled(2, (x, y) => at((b % 4) * 2 + x, Math.floor(b / 4) * 2 + y)).forEach((w, i) => (words[b * 4 + i] = w));
        return words;
    };
    const blocks = twiddled(4, (x, y) => y * 4 + x);
    it.each([
        ['VQ: 256 blocks, then the indices', NJD_TEXFMT.VQ, 256, 0],
        ["VQ with mipmaps: the smaller sizes' indices first", NJD_TEXFMT.VQ_MM, 256, 1 + 1 + 4],
        ['a small VQ: 16 blocks at this size', NJD_TEXFMT.SMALLVQ, 16, 0],
        ['a small VQ with mipmaps', NJD_TEXFMT.SMALLVQ_MM, 16, 1 + 1 + 4],
    ])('%s', (_, format, size, smaller) => {
        const pad = Array.from({ length: smaller }, () => 255);
        expect(channels(texture(format, 8, codebook(size), [...pad, ...blocks]))).toEqual(everyTexel(8));
    });

    it.each([
        [16, NJD_TEXFMT.SMALLVQ, 16],
        [32, NJD_TEXFMT.SMALLVQ, 32],
        [32, NJD_TEXFMT.SMALLVQ_MM, 64],
        [64, NJD_TEXFMT.SMALLVQ, 128],
    ])('a small VQ of side %i, type 0x%s: a codebook of %i blocks', (side, format, size) => {
        const smaller = format === NJD_TEXFMT.SMALLVQ ? 0 : 1 + (side * side / 4 - 1) / 3;
        const words = Array.from({ length: size * 4 }, (_, i) => (i >= (size - 1) * 4 ? 0x1f : RED));
        const t = texture(format, side, words, Array.from({ length: smaller + (side * side) / 4 }, () => size - 1));
        expect(new Set(channels(t).map(c => c.join()))).toEqual(new Set(['0,0,31']));
        expect(() => decodePvr({ ...t, data: t.data.slice(0, -1) })).toThrow(/bytes for a/);
    });

    it('refuses a twiddled texture shorter than its sizes, and an index past a small codebook', () => {
        expect(() => decodePvr(texture(NJD_TEXFMT.TWIDDLED_MM, 8, twiddled(8, at)))).toThrow(/bytes for 8×8/);
        expect(() => decodePvr(texture(NJD_TEXFMT.SMALLVQ, 8, codebook(16), Array.from({ length: 16 }, () => 16)))).toThrow(/block 16 of a codebook of 16/);
    });
});
