import { twiddledIndex } from '../pvr.js';

/* Hand-made PVM archives of made-up texels, for tests: no game data. */

export interface FakeTexture {
    readonly name: string;
    /** NJD_TEXFMT_ format word */
    readonly format: number;
    readonly size: number;
    /** the 16-bit texel at each column and row */
    readonly texel: (x: number, y: number) => number;
    /** a GBIX chunk before it (the game's PVMs have one) */
    readonly globalIndex?: number;
}

const ascii = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));
/* PVMH status: names and global indexes, as the game's PVMs are */
const STATUS = 0x0001 | 0x0008;
const ENTRY_BYTES = 2 + 28 + 4;

/** A PVM holding these textures, each stored twiddled. */
export function fakePvm(textures: readonly FakeTexture[]): Uint8Array {
    const parts: Uint8Array[] = [];
    const header = new Uint8Array(12 + textures.length * ENTRY_BYTES);
    const hv = new DataView(header.buffer);
    header.set(ascii('PVMH'));
    hv.setUint32(4, header.length - 8, true);
    hv.setUint16(8, STATUS, true);
    hv.setUint16(10, textures.length, true);
    textures.forEach((t, i) => {
        hv.setUint16(12 + i * ENTRY_BYTES, i, true);
        header.set(ascii(t.name), 12 + i * ENTRY_BYTES + 2);
    });
    parts.push(header);
    for (const t of textures) {
        if (t.globalIndex !== undefined) {
            const gbix = new Uint8Array(16);
            gbix.set(ascii('GBIX'));
            new DataView(gbix.buffer).setUint32(4, 8, true);
            new DataView(gbix.buffer).setUint32(8, t.globalIndex, true);
            parts.push(gbix);
        }
        const pvrt = new Uint8Array(16 + t.size * t.size * 2);
        const v = new DataView(pvrt.buffer);
        pvrt.set(ascii('PVRT'));
        v.setUint32(4, pvrt.length - 8, true);
        v.setUint16(8, t.format, true);
        v.setUint16(12, t.size, true);
        v.setUint16(14, t.size, true);
        for (let y = 0; y < t.size; y++) for (let x = 0; x < t.size; x++) v.setUint16(16 + twiddledIndex(x, y) * 2, t.texel(x, y), true);
        parts.push(pvrt);
    }
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }
    return out;
}
