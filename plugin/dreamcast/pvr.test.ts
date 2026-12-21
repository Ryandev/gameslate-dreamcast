import { describe, expect, it } from 'vitest';
import { fakePvm } from './fixtures/fake-pvm.js';
import { decodePvr, NJD_TEXFMT, readPvm, twiddledIndex } from './pvr.js';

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
        ['VQ', 0x0300 | NJD_TEXFMT.RGB_565, /type 0x300 isn't read/],
        ['a palette', 0x0500, /type 0x500 isn't read/],
        ['ARGB 8888', TWIDDLED | 0x06, /pixel format 0x6 isn't read/],
    ])('refuses %s', (_, format, error) => {
        const [t] = readPvm(fakePvm([{ name: 't', format, size: 2, texel: () => 0 }]));
        if (!t) throw new Error('no texture');
        expect(() => decodePvr(t)).toThrow(error);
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
