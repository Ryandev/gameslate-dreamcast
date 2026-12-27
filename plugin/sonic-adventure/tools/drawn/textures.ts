import { decodePvr, readPvm, twiddledIndex, NJD_TEXFMT, type PvmTexture } from '../../../dreamcast/pvr.js';

/* A texture archive's pictures, each read only in the size it's shown at: the smaller ones the disc has, or halved. */
export interface Texels {
    readonly side: number;
    /** RGBA */
    readonly pixels: Uint8Array;
    /** nothing on it is lighter than NIGHT: a place the game leaves unlit */
    readonly black: boolean;
}

const NIGHT = 40;
const isBlack = (pixels: Uint8Array): boolean => pixels.every((v, i) => i % 4 === 3 || v < NIGHT);

const before = (side: number): number => {
    let n = 0;
    for (let s = side >> 1; s > 0; s >>= 1) n += s * s;
    return n;
};
const FIVE = Uint8Array.from({ length: 32 }, (_, i) => Math.round((i * 255) / 31));
const SIX = Uint8Array.from({ length: 64 }, (_, i) => Math.round((i * 255) / 63));

/** Any texture the repo reads, whole and then averaged down to a square of that side: for the kinds the quick way below doesn't take. */
function shrunk(t: PvmTexture, side: number): Uint8Array {
    const { width, height, pixels } = decodePvr(t);
    const out = new Uint8Array(side * side * 4);
    for (let y = 0, o = 0; y < side; y++)
        for (let x = 0; x < side; x++, o += 4) {
            const [x0, y0] = [Math.floor((x * width) / side), Math.floor((y * height) / side)];
            const [x1, y1] = [Math.max(x0 + 1, Math.floor(((x + 1) * width) / side)), Math.max(y0 + 1, Math.floor(((y + 1) * height) / side))];
            const sum = [0, 0, 0, 0];
            for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) for (let q = 0; q < 4; q++) sum[q] = (sum[q] ?? 0) + (pixels[(v * width + u) * 4 + q] ?? 0);
            for (let q = 0; q < 4; q++) out[o + q] = (sum[q] ?? 0) / ((x1 - x0) * (y1 - y0));
        }
    return out;
}

/** A texture at one of its smaller sizes: read straight there where the disc holds them. */
export function decodeAt(t: PvmTexture, side: number): Uint8Array {
    const type = t.format & NJD_TEXFMT.TYPE_MASK;
    const colour = t.format & NJD_TEXFMT.COLOR_MASK;
    const vq = type === NJD_TEXFMT.VQ_MM;
    /* a colour format the whole reader doesn't know throws there */
    const known = colour === NJD_TEXFMT.RGB_565 || colour === NJD_TEXFMT.ARGB_4444 || colour === NJD_TEXFMT.ARGB_1555;
    if (!known || t.width !== t.height || (!vq && type !== NJD_TEXFMT.TWIDDLED_MM)) return shrunk(t, side);
    const view = new DataView(t.data.buffer, t.data.byteOffset, t.data.byteLength);
    const out = new Uint8Array(side * side * 4);
    const from = vq ? 2048 + 1 + before(side / 2) : 2 * (1 + before(side));
    const spread = Array.from({ length: side }, (_, i) => twiddledIndex(0, i));
    for (let y = 0, o = 0; y < side; y++)
        for (let x = 0; x < side; x++, o += 4) {
            const at = vq
                ? (t.data[from + 2 * (spread[x >> 1] ?? 0) + (spread[y >> 1] ?? 0)] ?? 0) * 8 + 4 * (x & 1) + 2 * (y & 1)
                : from + 2 * (2 * (spread[x] ?? 0) + (spread[y] ?? 0));
            const v = view.getUint16(at, true);
            if (colour === NJD_TEXFMT.RGB_565) {
                out[o] = FIVE[v >> 11] ?? 0;
                out[o + 1] = SIX[(v >> 5) & 63] ?? 0;
                out[o + 2] = FIVE[v & 31] ?? 0;
                out[o + 3] = 255;
            } else if (colour === NJD_TEXFMT.ARGB_4444) {
                out[o] = ((v >> 8) & 15) * 17;
                out[o + 1] = ((v >> 4) & 15) * 17;
                out[o + 2] = (v & 15) * 17;
                out[o + 3] = (v >> 12) * 17;
            } else {
                out[o] = FIVE[(v >> 10) & 31] ?? 0;
                out[o + 1] = FIVE[(v >> 5) & 31] ?? 0;
                out[o + 2] = FIVE[v & 31] ?? 0;
                out[o + 3] = v & 0x8000 ? 255 : 0;
            }
        }
    return out;
}

/** What a painter asks for: a texture's own side, and the texture halved `level` times. */
export interface TextureSource {
    side(index: number): number;
    at(index: number, level: number): Texels;
}

/** Every texture a plain white: what an act's faces cover, where its archive isn't among the files. */
export const BLANK: TextureSource = { side: () => 4, at: () => ({ side: 4, pixels: new Uint8Array(64).fill(255), black: false }) };

export class Textures implements TextureSource {
    private readonly list: PvmTexture[];
    private readonly known = new Map<number, Texels>();
    constructor(pvm: Uint8Array) {
        this.list = readPvm(pvm);
    }
    side(index: number): number {
        const t = this.list[index];
        if (!t) throw new Error(`no texture ${index} among ${this.list.length}`);
        return t.width;
    }
    /** halved `level` times, 4 texels a side at least */
    at(index: number, level: number): Texels {
        const t = this.list[index];
        if (!t) throw new Error(`no texture ${index} among ${this.list.length}`);
        const side = Math.max(4, t.width >> level);
        const key = index * 1024 + side;
        const known = this.known.get(key);
        if (known) return known;
        const pixels = decodeAt(t, Math.min(side, t.width));
        const texels = { side: Math.min(side, t.width), pixels, black: isBlack(pixels) };
        this.known.set(key, texels);
        return texels;
    }
}
