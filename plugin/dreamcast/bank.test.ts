import { describe, expect, it } from 'vitest';
import { bankRun, NJB_LIST_HEAD_BYTES, readPvb } from './bank.js';
import { EVAL, FakeRam } from './fixtures/fake-ninja.js';
import { drawnFaces } from './ninja.js';
import { decodePvr, NJD_TEXFMT } from './pvr.js';

/* hand-made banks: no game data */
const HEAD = 8;
const VERSION = 4;

/** An NJB of runs, each a kind and its bytes. */
function njb(runs: ReadonlyArray<readonly [number, Uint8Array]>, version = VERSION): Uint8Array {
    const out = [0x4e, 0x4a, 0x42, version, 0, 0, 0, 0];
    for (const [kind, data] of runs) {
        out.push(kind, 0, 0, 0, data.length & 255, data.length >> 8, 0, 0, ...data);
        while (out.length % 4 !== 0) out.push(0xcd);
    }
    return Uint8Array.from([...out, 0, 0, 0, 0, 0, 0, 0, 0]);
}

describe('bankRun', () => {
    it("reads a model and its motion out of their own runs, each pointer an offset from its run's start", () => {
        const models = new FakeRam(0);
        /* an offset of 0 is no pointer, so nothing starts there */
        models.alloc(4);
        const object = models.object({ model: models.square({ flags: 0, argb: 0xffffffff, texture: 0 }), flags: EVAL.unitPos });
        const motions = new FakeRam(0);
        motions.alloc(4);
        const motion = motions.motion([{ pos: { x: 40, y: 0, z: 0 } }]);
        /* a bank's motion names its list's head, two words before its records */
        const records = new DataView(motions.data.buffer).getUint32(motion, true);
        motions.u32(motion, records - NJB_LIST_HEAD_BYTES);
        /* an odd size, so the next run starts on the padding's end */
        const first = Uint8Array.of(1, 2, 3, 4, 5);
        const bank = njb([[3, first], [1, models.data], [3, motions.data]]);
        const modelsAt = HEAD + 8 + 8 + 8;
        const motionsAt = modelsAt + models.data.length + 8;
        const model = bankRun(bank, modelsAt + object);
        const played = bankRun(bank, motionsAt + motion);
        expect([model.at, played.at]).toEqual([object, motion]);
        const [face] = drawnFaces(model.mem, model.at, { motion: { ...played, headBytes: NJB_LIST_HEAD_BYTES } });
        expect(face?.corners[0].pos).toEqual({ x: 39, y: -1, z: 0 });
    });

    it('refuses another file, another version, an offset in no run and a run past the end', () => {
        const bank = njb([[1, new Uint8Array(16)]]);
        expect(() => bankRun(Uint8Array.from([...'PVMH....'].map(c => c.charCodeAt(0))), 16)).toThrow(/no NJB/);
        expect(() => bankRun(njb([], 3), 16)).toThrow(/version 3, not 4/);
        expect(() => bankRun(bank, 12)).toThrow(/no run .* holds offset 12/);
        expect(() => bankRun(bank, 32)).toThrow(/no run .* holds offset 32/);
        expect(() => bankRun(bank.subarray(0, 24), 16)).toThrow(/past its end/);
    });
});

describe('readPvb', () => {
    it("reads each texture from where its entry says, with its format and size", () => {
        const bank = new Uint8Array(HEAD + 2 * 16 + 16);
        const v = new DataView(bank.buffer);
        [0x50, 0x56, 0x42, 2].forEach((b, i) => v.setUint8(i, b));
        v.setUint16(4, 2, true);
        const RED = 0xf800;
        const GREEN = 0x07e0;
        [RED, GREEN].forEach((colour, i) => {
            const pixels = HEAD + 2 * 16 + i * 8;
            v.setUint32(HEAD + i * 16, pixels, true);
            v.setUint32(HEAD + i * 16 + 4, NJD_TEXFMT.TWIDDLED | NJD_TEXFMT.RGB_565, true);
            v.setUint32(HEAD + i * 16 + 8, 0x1234, true);
            v.setUint16(HEAD + i * 16 + 12, 2, true);
            v.setUint16(HEAD + i * 16 + 14, 2, true);
            for (let k = 0; k < 4; k++) v.setUint16(pixels + k * 2, colour, true);
        });
        expect(readPvb(bank).map(t => [...decodePvr(t).pixels.subarray(0, 4)])).toEqual([[255, 0, 0, 255], [0, 255, 0, 255]]);
        expect(() => readPvb(njb([]))).toThrow(/no PVB/);
    });
});
