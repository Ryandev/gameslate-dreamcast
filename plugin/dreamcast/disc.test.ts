import { describe, expect, it } from 'vitest';
import { findDisc, parseGdi } from './disc.js';
import { fakeDisc, input } from './fixtures/fake-disc.js';

const big = Uint8Array.from({ length: 5000 }, (_, i) => i & 0xff);
const files = { '1ST_READ.BIN': Uint8Array.of(1, 2, 3), 'SONICADV/STG01.PRS': big };

describe('parseGdi', () => {
    it('reads each track, a quoted file name with spaces too', () => {
        expect(parseGdi('2\r\n1 0 4 2352 track01.bin 0\r\n2 45000 4 2048 "a b.iso" 0\r\n')).toEqual([
            { number: 1, lba: 0, data: true, sectorBytes: 2352, file: 'track01.bin' },
            { number: 2, lba: 45000, data: true, sectorBytes: 2048, file: 'a b.iso' },
        ]);
    });

    it('says text that is no .gdi is none', () => {
        expect(parseGdi('hello')).toBeNull();
    });

    it.each([
        ['a line that is no track', '1\nnot a track\n', /isn't a track/],
        ['a sector size no disc has', '1\n1 0 4 512 t.bin 0\n', /512-byte/],
        ['a count that disagrees', '2\n1 0 4 2352 t.bin 0\n', /says 2 tracks and lists 1/],
    ])('refuses %s', (_, text, error) => {
        expect(() => parseGdi(text)).toThrow(error);
    });
});

describe('findDisc', () => {
    it.each([
        ['raw sectors', true],
        ['2048-byte sectors', false],
    ])('lists and reads the files of a disc of %s', (_, raw) => {
        const disc = findDisc(fakeDisc({ files, raw }), 'MK-51000', 'V1.005');
        expect(disc?.files.get('SONICADV/STG01.PRS')?.size).toBe(5000);
        expect(disc?.read('1ST_READ.BIN')).toEqual(files['1ST_READ.BIN']);
        expect(disc?.read('SONICADV/STG01.PRS')).toEqual(big);
    });

    it('finds a disc whose files sit one folder down, their names in any case', () => {
        expect(findDisc(fakeDisc({ files, folder: 'game/' }), 'MK-51000', 'V1.005')?.read('SONICADV/STG01.PRS')).toEqual(big);
    });

    it('passes over another disc, or another version of this one', () => {
        expect(findDisc(fakeDisc({ files, product: 'MK-51052' }), 'MK-51000', 'V1.005')).toBeUndefined();
        expect(findDisc(fakeDisc({ files, version: 'V1.000' }), 'MK-51000', 'V1.005')).toBeUndefined();
    });

    it('passes over a .gdi whose tracks are not all there', () => {
        const inputs = fakeDisc({ files }).filter(f => !f.name.endsWith('track03.bin'));
        expect(findDisc(inputs, 'MK-51000', 'V1.005')).toBeUndefined();
    });

    it('passes over a .gdi in another folder from its tracks', () => {
        const [gdi, ...tracks] = fakeDisc({ files });
        if (!gdi) throw new Error('no gdi');
        expect(findDisc([input(`other/${gdi.name}`, gdi.read(0, gdi.size)), ...tracks], 'MK-51000', 'V1.005')).toBeUndefined();
    });

    it('reads a file from the later of two high-density data tracks', () => {
        const disc = findDisc(fakeDisc({ files, splitAt: 1 }), 'MK-51000', 'V1.005');
        expect(disc?.read('SONICADV/STG01.PRS')).toEqual(big);
        expect(disc?.read('1ST_READ.BIN')).toEqual(files['1ST_READ.BIN']);
    });

    it.each([
        ['no ISO 9660 volume', (b: Uint8Array) => b.fill(0, 16 * 2352, 17 * 2352), /no ISO 9660 volume/],
        ['a track cut short', (b: Uint8Array) => b.subarray(0, 19 * 2352), /past the end of track03.bin/],
    ])('refuses a disc with %s', (_, spoil, error) => {
        const inputs = fakeDisc({ files }).map(f => (f.name === 'track03.bin' ? input(f.name, spoil(f.read(0, f.size))) : f));
        expect(() => findDisc(inputs, 'MK-51000', 'V1.005')).toThrow(error);
    });

    it('refuses to read a file the disc lacks', () => {
        expect(() => findDisc(fakeDisc({ files }), 'MK-51000', 'V1.005')?.read('SONICADV/STG02.PRS')).toThrow(/no SONICADV\/STG02.PRS/);
    });
});
