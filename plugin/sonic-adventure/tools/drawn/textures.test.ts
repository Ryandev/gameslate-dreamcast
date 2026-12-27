import { expect, it } from 'vitest';
import { decodePvr, NJD_TEXFMT } from '../../../dreamcast/pvr.js';
import { fakePvm } from '../../../dreamcast/fixtures/fake-pvm.js';
import { decodeAt, Textures } from './textures.js';

it('averages down a kind it has no quick way for', () => {
    /* 4 by 2 texels in rows: the left half red, the right half blue */
    const data = new Uint8Array(new Uint16Array([0xf800, 0xf800, 0x1f, 0x1f, 0xf800, 0xf800, 0x1f, 0x1f]).buffer);
    const t = { name: 'T', format: NJD_TEXFMT.RECTANGLE | NJD_TEXFMT.RGB_565, width: 4, height: 2, data };
    expect([...decodeAt(t, 2)]).toEqual([255, 0, 0, 255, 0, 0, 255, 255, 255, 0, 0, 255, 0, 0, 255, 255]);
});

it('SA-38: tells a texture with no light on it from a dark one', () => {
    const format = NJD_TEXFMT.TWIDDLED | NJD_TEXFMT.RGB_565;
    const textures = new Textures(fakePvm([{ name: 'unlit', format, size: 4, texel: () => 0x0841 }, { name: 'dark', format, size: 4, texel: x => (x ? 0 : 0x0010) }]));
    expect([textures.at(0, 0).black, textures.at(1, 0).black]).toEqual([true, false]);
    expect(() => textures.at(2, 0)).toThrow('no texture 2 among 2');
});

it.each([NJD_TEXFMT.RGB_565, NJD_TEXFMT.ARGB_4444, NJD_TEXFMT.ARGB_1555])('reads a mipmapped texture at its own size as the whole reader does (format %i)', colour => {
    const side = 8;
    /* made-up bytes, each its own: a wrong offset or order shows */
    const bytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 73 + (i >> 8) * 11) & 255);
    const smaller = 1 + 4 + 16;
    const plain = { name: 'T', format: NJD_TEXFMT.TWIDDLED_MM | colour, width: side, height: side, data: bytes(2 * (1 + smaller + side * side)) };
    const packed = { ...plain, format: NJD_TEXFMT.VQ_MM | colour, data: bytes(2048 + 1 + 1 + 4 + 16) };
    for (const t of [plain, packed]) expect(decodeAt(t, side)).toEqual(new Uint8Array(decodePvr(t).pixels));
});

it('refuses a colour format it does not know, at any size', () => {
    const t = { name: 'T', format: NJD_TEXFMT.TWIDDLED_MM | 3, width: 8, height: 8, data: new Uint8Array(256) };
    expect(() => decodeAt(t, 4)).toThrow();
});
