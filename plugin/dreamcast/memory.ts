/*
 * The Dreamcast's RAM as a set of files loaded at known addresses: a game's boot file and the
 * module (an overlay) it loads for a stage. The SH-4 sees main RAM through several mirrors
 * (0x0C000000, 0x8C000000, 0xAC000000), so an address is compared by its low 29 bits. Reads are
 * little-endian, as the SH-4 runs.
 */

const PHYSICAL = 0x1fffffff;

/** A file as the game loads it: its bytes from `origin`. */
export interface Loaded {
    readonly name: string;
    readonly origin: number;
    readonly data: Uint8Array;
}

export interface Memory {
    u8(address: number): number;
    u16(address: number): number;
    s16(address: number): number;
    u32(address: number): number;
    s32(address: number): number;
    f32(address: number): number;
    /** The NUL-terminated Latin-1 text at the address (at most `max` bytes). */
    text(address: number, max?: number): string;
    /** Whether the address lies in one of the loaded files. */
    holds(address: number): boolean;
}

/** RAM holding these files. A read outside them throws, naming the address: a pointer that leads
 * nowhere is a wrong file or a wrong table, never a zero. */
export function memoryOf(files: readonly Loaded[]): Memory {
    const parts = files.map(f => ({
        name: f.name,
        start: f.origin & PHYSICAL,
        data: f.data,
        view: new DataView(f.data.buffer, f.data.byteOffset, f.data.byteLength),
    }));
    for (const a of parts) {
        for (const b of parts) {
            if (a !== b && a.start < b.start + b.data.length && b.start < a.start + a.data.length) {
                throw new Error(`${a.name} and ${b.name} overlap in RAM`);
            }
        }
    }
    const find = (address: number, bytes: number) => {
        const p = address & PHYSICAL;
        const part = parts.find(f => p >= f.start && p + bytes <= f.start + f.data.length);
        if (!part) throw new Error(`no loaded file holds 0x${(address >>> 0).toString(16)}`);
        return { view: part.view, at: p - part.start };
    };
    return {
        u8: a => {
            const { view, at } = find(a, 1);
            return view.getUint8(at);
        },
        u16: a => {
            const { view, at } = find(a, 2);
            return view.getUint16(at, true);
        },
        s16: a => {
            const { view, at } = find(a, 2);
            return view.getInt16(at, true);
        },
        u32: a => {
            const { view, at } = find(a, 4);
            return view.getUint32(at, true);
        },
        s32: a => {
            const { view, at } = find(a, 4);
            return view.getInt32(at, true);
        },
        f32: a => {
            const { view, at } = find(a, 4);
            return view.getFloat32(at, true);
        },
        text: (a, max = 256) => {
            let s = '';
            for (let i = 0; i < max; i++) {
                const { view, at } = find(a + i, 1);
                const c = view.getUint8(at);
                if (c === 0) return s;
                s += String.fromCharCode(c);
            }
            throw new Error(`no end to the text at 0x${(a >>> 0).toString(16)} within ${max} bytes`);
        },
        holds: a => parts.some(f => (a & PHYSICAL) >= f.start && (a & PHYSICAL) < f.start + f.data.length),
    };
}
