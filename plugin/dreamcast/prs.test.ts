import { describe, expect, it } from 'vitest';
import { prsLiterals } from './fixtures/fake-ninja.js';
import { decompressPrs } from './prs.js';

/* Hand-made PRS streams, bit by bit as prskit.c's header has them: control bits from the low end. */
describe('decompressPrs', () => {
    it('unpacks literal bytes, past the first buffer it guesses', () => {
        const data = Uint8Array.from({ length: 5000 }, (_, i) => (i * 7) & 0xff);
        expect(decompressPrs(prsLiterals(data))).toEqual(data);
    });

    it('copies a short run from up to 256 back (00 x y b)', () => {
        /* control bits, low first: 1 'a', 1 'b', 0 0 x=1 y=0 (2*1 + 0 + 2 = 4 bytes, from 256 - 0xfe
         * = 2 back), then the end's 0 1 and its zero word */
        const control = 0b1 | (0b1 << 1) | (0 << 2) | (0 << 3) | (1 << 4) | (0 << 5) | (0 << 6) | (1 << 7);
        const stream = [control, 0x61, 0x62, 0xfe, 0, 0];
        expect([...decompressPrs(Uint8Array.from(stream))].map(c => String.fromCharCode(c)).join('')).toBe('ababab');
    });

    it('copies a long run (01 w), its length in w and, with w & 7 = 0, in the next byte', () => {
        /* 1 'z', then 0 1 w: back = 8192 - (w >> 3) = 1, length (w & 7) + 2 = 4 */
        const w = ((8192 - 1) << 3) | 2;
        /* then 0 1 w2 n: back 1, length n + 1 = 3; then the end 0 1 0 0 */
        const w2 = (8192 - 1) << 3;
        const control = 0b1 | (0 << 1) | (1 << 2) | (0 << 3) | (1 << 4) | (0 << 5) | (1 << 6);
        const stream = [control, 0x7a, w & 0xff, w >> 8, w2 & 0xff, w2 >> 8, 2, 0, 0];
        expect(decompressPrs(Uint8Array.from(stream))).toEqual(new Uint8Array(1 + 4 + 3).fill(0x7a));
    });

    it('refuses data that runs out before its end', () => {
        expect(() => decompressPrs(prsLiterals(Uint8Array.of(1, 2, 3)).slice(0, -2))).toThrow(/runs out/);
    });

    it('refuses a copy from before the start: not PRS', () => {
        expect(() => decompressPrs(Uint8Array.of(0b0000, 0xfe))).toThrow(/before the start/);
    });
});
