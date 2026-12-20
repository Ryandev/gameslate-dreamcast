import { describe, expect, it } from 'vitest';
import { FakeRam } from '../../dreamcast/fixtures/fake-ninja.js';
import { memoryOf } from '../../dreamcast/memory.js';
import { landTableOf, readLand, SA_SURFACE } from './lands.js';

const ORIGIN = 0x8c900000;

/* one land table of `entries` entries, each a flat square's object or the model pointer given */
function table(entries: Array<{ model?: number; flags?: number }>, tableFlags = 0, count = entries.length) {
    const ram = new FakeRam(ORIGIN);
    const at = ram.alloc(entries.length * 36);
    entries.forEach((e, i) => {
        ram.u32(at + i * 36 + 24, ram.object({ model: e.model ?? ram.floor(0, 0, 10, 0) }));
        ram.u32(at + i * 36 + 32, e.flags ?? SA_SURFACE.solid);
    });
    const t = ram.alloc(36);
    ram.s16(t, count);
    ram.s16(t + 4, tableFlags);
    ram.u32(t + 12, at);
    return { mem: memoryOf([{ name: 'module', origin: ORIGIN, data: ram.data }]), t };
}

describe('readLand', () => {
    it('reads each entry, its flags and its triangles', () => {
        const { mem, t } = table([{ flags: SA_SURFACE.solid }, { flags: SA_SURFACE.water }]);
        const land = readLand(mem, t);
        expect(land.map(p => [p.flags, p.triangles.length])).toEqual([
            [SA_SURFACE.solid, 2],
            [SA_SURFACE.water, 2],
        ]);
    });

    it("draws nothing for world.c's LAND_NO_MODEL, a number held where a model goes", () => {
        const { mem, t } = table([{ model: 405 }]);
        expect(readLand(mem, t)).toEqual([{ flags: SA_SURFACE.solid, triangles: [] }]);
    });

    it.each([
        ['a count no act has', [], 0, 5000, /5000 entries/],
        ['a negative count', [], 0, -1, /-1 entries/],
        ['a table naming a file (LAND_FILE)', [{}], 0x10, 1, /LAND_FILE/],
    ])('refuses %s', (_, entries, flags, count, error) => {
        const { mem, t } = table(entries, flags, count);
        expect(() => readLand(mem, t)).toThrow(error);
    });
});

describe('landTableOf', () => {
    it.each([
        [43, 0],
        [-1, 0],
        [1, 8],
        [1, 0.5],
    ])('refuses stage %d act %d, outside world_lands', (stage, act) => {
        expect(() => landTableOf(memoryOf([]), stage, act)).toThrow(/no stage/);
    });
});
