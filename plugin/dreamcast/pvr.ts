import { Bytes } from '@mabelguide/sdk';

/*
 * PVM, the Dreamcast's texture archive, and the PVR textures in it. Facts from
 * reshaped/sonic-adventure's Ninja headers (sdk/include/ninja.h's NJD_TEXFMT_ values,
 * sdk/ninja/njpvr.h's chunks, njLoadTexturePvmFile.c's PVMH entries); no code taken.
 *
 * A PVM is a PVMH chunk (its name, its size after that word, a 2-byte status and a 2-byte count,
 * then an entry a texture: a 2-byte number and a field for each status bit set), then each
 * texture in entry order: an optional GBIX chunk (its global index), then a PVRT chunk (the
 * format word, width and height, the pixels). A chunk's size counts the bytes after its size word.
 * Each texel is 16 bits, little-endian. A twiddled texture is a square stored in Morton order:
 * a texel's index takes its row's bits at the even places and its column's at the odd ones. One
 * with mipmaps holds its smaller sizes first, from 1 × 1 up, after a texel of padding. A VQ
 * texture is a codebook of 2 × 2 blocks (four texels each, twiddled) and a twiddled square of
 * bytes, each naming a block; a small one's codebook has fewer blocks. A rectangle isn't twiddled:
 * its texels run row by row.
 */

export interface RgbaImage {
    readonly width: number;
    readonly height: number;
    /** RGBA, width × height × 4 bytes */
    readonly pixels: Uint8Array;
}

export interface PvmTexture {
    /** the entry's name, as the game names the texture */
    readonly name: string;
    /** NJD_TEXFMT_: the pixel format in the low byte, the texture type in the next */
    readonly format: number;
    readonly width: number;
    readonly height: number;
    /** the PVRT chunk's data after its width and height */
    readonly data: Uint8Array;
}

const CHUNK_HEADER_BYTES = 8;
const PVMH_FIELDS_BYTES = 4;
const ENTRY_NUMBER_BYTES = 2;
/* PVMH status bits and the fields they add to an entry (njLoadTexturePvmFile.c) */
const PVMH_PVRNAME = 0x0001;
const PVM_NAME_SIZE = 28;
const PVMH_CATEGORYCODE = 0x0002;
const PVMH_ENTRYINFO = 0x0004;
const PVMH_GLOBALINDEX = 0x0008;
const PVRT_HEADER_BYTES = 16;

/* NJD_TEXFMT_ (ninja.h) */
export const NJD_TEXFMT = {
    ARGB_1555: 0x00,
    RGB_565: 0x01,
    ARGB_4444: 0x02,
    TWIDDLED: 0x0100,
    TWIDDLED_MM: 0x0200,
    VQ: 0x0300,
    VQ_MM: 0x0400,
    RECTANGLE: 0x0900,
    SMALLVQ: 0x1000,
    SMALLVQ_MM: 0x1100,
    COLOR_MASK: 0xff,
    TYPE_MASK: 0xff00,
} as const;

const tagAt = (d: Uint8Array, at: number): string => new Bytes(d).toString('latin1', at, at + 4);

/** The textures of a PVM, in its entries' order. Throws on bytes that aren't one, or a texture
 * whose chunk runs past the end. */
export function readPvm(d: Uint8Array): PvmTexture[] {
    const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
    if (d.length < CHUNK_HEADER_BYTES + PVMH_FIELDS_BYTES || tagAt(d, 0) !== 'PVMH') throw new Error('not a PVM (no PVMH chunk)');
    const status = v.getUint16(CHUNK_HEADER_BYTES, true);
    const count = v.getUint16(CHUNK_HEADER_BYTES + 2, true);
    const entryBytes =
        ENTRY_NUMBER_BYTES +
        (status & PVMH_PVRNAME ? PVM_NAME_SIZE : 0) +
        (status & PVMH_CATEGORYCODE ? 2 : 0) +
        (status & PVMH_ENTRYINFO ? 2 : 0) +
        (status & PVMH_GLOBALINDEX ? 4 : 0);
    const entries = CHUNK_HEADER_BYTES + PVMH_FIELDS_BYTES;
    let at = CHUNK_HEADER_BYTES + v.getUint32(4, true);
    if (entries + count * entryBytes > at || at > d.length) throw new Error(`PVM: ${count} entries don't fit its ${at}-byte header`);
    const textures: PvmTexture[] = [];
    for (let i = 0; i < count; i++) {
        const entry = entries + i * entryBytes + ENTRY_NUMBER_BYTES;
        const name = status & PVMH_PVRNAME ? new Bytes(d).toString('latin1', entry, entry + PVM_NAME_SIZE).replace(/\0.*$/s, '') : '';
        if (at + CHUNK_HEADER_BYTES <= d.length && tagAt(d, at) === 'GBIX') at += CHUNK_HEADER_BYTES + v.getUint32(at + 4, true);
        if (at + PVRT_HEADER_BYTES > d.length || tagAt(d, at) !== 'PVRT') throw new Error(`PVM texture ${i} (${name}): no PVRT chunk at ${at}`);
        const size = v.getUint32(at + 4, true);
        const end = at + CHUNK_HEADER_BYTES + size;
        if (end > d.length) throw new Error(`PVM texture ${i} (${name}) runs past the end`);
        textures.push({
            name,
            format: v.getUint16(at + 8, true),
            width: v.getUint16(at + 12, true),
            height: v.getUint16(at + 14, true),
            data: d.subarray(at + PVRT_HEADER_BYTES, end),
        });
        at = end;
    }
    return textures;
}

/** A texel's index in a twiddled square: the row's bits at the even places, the column's at the odd. */
export function twiddledIndex(x: number, y: number): number {
    let index = 0;
    for (let bit = 0; 1 << bit <= Math.max(x, y); bit++) {
        index |= ((y >> bit) & 1) << (2 * bit);
        index |= ((x >> bit) & 1) << (2 * bit + 1);
    }
    return index;
}

/** n bits of a texel scaled to a byte. */
const expand = (value: number, bits: number): number => Math.round((value * 255) / ((1 << bits) - 1));

/** A 16-bit texel as RGBA. */
function texelToRgba(texel: number, color: number): [number, number, number, number] {
    switch (color) {
        case NJD_TEXFMT.ARGB_1555:
            return [expand((texel >> 10) & 31, 5), expand((texel >> 5) & 31, 5), expand(texel & 31, 5), texel & 0x8000 ? 255 : 0];
        case NJD_TEXFMT.RGB_565:
            return [expand((texel >> 11) & 31, 5), expand((texel >> 5) & 63, 6), expand(texel & 31, 5), 255];
        case NJD_TEXFMT.ARGB_4444:
            return [expand((texel >> 8) & 15, 4), expand((texel >> 4) & 15, 4), expand(texel & 15, 4), expand(texel >> 12, 4)];
        default:
            throw new Error(`PVR pixel format 0x${color.toString(16)} isn't read`);
    }
}

/* a VQ block's texels, and its bytes in the codebook */
const BLOCK_TEXELS = 4;
const BLOCK_BYTES = BLOCK_TEXELS * 2;
const VQ_BLOCKS = 256;
const MM_PADDING_TEXELS = 1;

/** How many texels or blocks of a square with mipmaps come before its full size: every smaller
 * power of two's. */
function mipmapsBefore(side: number): number {
    let n = 0;
    for (let s = side >> 1; s > 0; s >>= 1) n += s * s;
    return n;
}

/* a texel's place in the data, by its row and column */
type TexelAt = (x: number, y: number) => number;

/** Where a square VQ texture's texels are: in the block its byte names. The bytes left after the
 * indices say how many blocks a small one's codebook has; a chunk pads its end. */
function vqTexels(t: PvmTexture, blocks: number, mipmaps: boolean): TexelAt {
    /* one block spans two texels, so its mipmaps stop at 2 × 2, whose one block the 1 × 1 shares */
    const side = t.width / 2;
    const indices = blocks * BLOCK_BYTES + (mipmaps ? mipmapsBefore(side) + 1 : 0);
    if (t.data.length < indices + side * side) throw new Error(`${t.name}: ${t.data.length} bytes for a ${t.width}×${t.height} VQ texture of ${blocks} blocks`);
    return (x, y) => {
        const block = t.data[indices + twiddledIndex(x >> 1, y >> 1)] ?? 0;
        if (block >= blocks) throw new Error(`${t.name}: block ${block} of a codebook of ${blocks}`);
        return block * BLOCK_BYTES + twiddledIndex(x & 1, y & 1) * 2;
    };
}

/** A small VQ codebook's blocks, by the texture's side (the page shapes sizes go to in
 * sdk/ninja/fballoc_kamui_lib.c); a side past 64 has no small page, so a whole codebook. */
function smallVqBlocks(side: number, mipmaps: boolean): number {
    if (side <= 16) return 16;
    if (side === 32) return mipmaps ? 64 : 32;
    if (side === 64) return mipmaps ? VQ_BLOCKS : 128;
    return VQ_BLOCKS;
}

function texelsOf(t: PvmTexture): TexelAt {
    const type = t.format & NJD_TEXFMT.TYPE_MASK;
    switch (type) {
        case NJD_TEXFMT.TWIDDLED:
        case NJD_TEXFMT.TWIDDLED_MM: {
            const first = type === NJD_TEXFMT.TWIDDLED ? 0 : (MM_PADDING_TEXELS + mipmapsBefore(t.width)) * 2;
            if (t.data.length < first + t.width * t.height * 2) throw new Error(`${t.name}: ${t.data.length} bytes for ${t.width}×${t.height} texels`);
            return (x, y) => first + twiddledIndex(x, y) * 2;
        }
        case NJD_TEXFMT.VQ:
        case NJD_TEXFMT.VQ_MM:
            return vqTexels(t, VQ_BLOCKS, type === NJD_TEXFMT.VQ_MM);
        case NJD_TEXFMT.SMALLVQ:
        case NJD_TEXFMT.SMALLVQ_MM:
            return vqTexels(t, smallVqBlocks(t.width, type === NJD_TEXFMT.SMALLVQ_MM), type === NJD_TEXFMT.SMALLVQ_MM);
        case NJD_TEXFMT.RECTANGLE:
            return (x, y) => (y * t.width + x) * 2;
        default:
            throw new Error(`${t.name}: PVR type 0x${type.toString(16)} isn't read`);
    }
}

/** A 16-bit texture as RGBA, a twiddled one its full size where it has mipmaps. Throws on any other
 * type (palettes: no picture read yet needs one) or on data too short for its size. */
export function decodePvr(t: PvmTexture): RgbaImage {
    const color = t.format & NJD_TEXFMT.COLOR_MASK;
    if ((t.format & NJD_TEXFMT.TYPE_MASK) !== NJD_TEXFMT.RECTANGLE) {
        if (t.width !== t.height) throw new Error(`${t.name}: a twiddled texture ${t.width}×${t.height}, not square`);
        /* a side that isn't a power of two would twiddle past the data, never a picture */
        if ((t.width & (t.width - 1)) !== 0 || t.width < 2) throw new Error(`${t.name}: a twiddled side of ${t.width}, not a power of two`);
    }
    const at = texelsOf(t);
    const pixels = new Uint8Array(t.width * t.height * 4);
    /* a DataView read throws past the data rather than reading a hole as black */
    const texels = new DataView(t.data.buffer, t.data.byteOffset, t.data.byteLength);
    for (let y = 0; y < t.height; y++) {
        for (let x = 0; x < t.width; x++) {
            pixels.set(texelToRgba(texels.getUint16(at(x, y), true), color), (y * t.width + x) * 4);
        }
    }
    return { width: t.width, height: t.height, pixels };
}
