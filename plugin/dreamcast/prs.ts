/*! Derived from reshaped/sonic-adventure's tools/prskit (MIT, Copyright (c) 2026 Kyle Mayer): the PRS format as prskit.c's header describes it */

/*
 * PRS, SEGA's LZ77 with control bits between the data, which Sonic Adventure's stage files
 * (`STG01.PRS`) are stored in. A control byte is read whenever a bit is needed and none is left,
 * its bits taken from the low end. Each item is one of:
 *
 *   1 b        the byte b
 *   00 x y b   copy 2x + y + 2 bytes (2-5) from 256 - b back
 *   01 w       copy (w & 7) + 2 bytes (3-9) from 8192 - (w >> 3) back (w a little-endian word)
 *   01 w n     the same with w & 7 = 0: copy n + 1 bytes
 *   01 0       the end
 */

/** The bytes PRS data unpacks to. Throws on data that runs out before its end, or copies from
 * before its start: a file that isn't PRS fails, never decodes to noise. */
export function decompressPrs(src: Uint8Array): Uint8Array {
    let out = new Uint8Array(Math.max(1024, src.length * 4));
    let size = 0;
    let at = 0;
    let control = 0;
    let left = 0;
    const byte = (): number => {
        const b = src[at++];
        if (b === undefined) throw new Error(`PRS data runs out at byte ${at - 1} of ${src.length}`);
        return b;
    };
    const bit = (): number => {
        if (left === 0) {
            control = byte();
            left = 8;
        }
        const b = control & 1;
        control >>= 1;
        left--;
        return b;
    };
    const room = (n: number) => {
        if (size + n <= out.length) return;
        const grown = new Uint8Array(Math.max(out.length * 2, size + n));
        grown.set(out.subarray(0, size));
        out = grown;
    };
    const copy = (back: number, length: number) => {
        const from = size - back;
        if (from < 0) throw new Error(`PRS copy from ${back} back at byte ${size}, before the start`);
        room(length);
        for (let i = 0; i < length; i++) out[size + i] = out[from + i] ?? 0;
        size += length;
    };
    for (;;) {
        if (bit()) {
            room(1);
            out[size++] = byte();
            continue;
        }
        if (!bit()) {
            const length = bit() * 2 + bit() + 2;
            copy(256 - byte(), length);
            continue;
        }
        const w = byte() | (byte() << 8);
        if (w === 0) break;
        const back = 8192 - (w >> 3);
        const short = w & 7;
        copy(back, short === 0 ? byte() + 1 : short + 2);
    }
    return out.slice(0, size);
}
