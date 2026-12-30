import type { AssetOutput, LocationMeta } from '@mabelguide/sdk';
import { currentLocationFirst } from '@mabelguide/sdk/assets-core';
import { describe, expect, it, vi } from 'vitest';
import { fakeDisc } from '../../../dreamcast/fixtures/fake-disc.js';
import { prsLiterals } from '../../../dreamcast/fixtures/fake-ninja.js';
import { fakePvm } from '../../../dreamcast/fixtures/fake-pvm.js';
import { NJD_TEXFMT } from '../../../dreamcast/pvr.js';
import { fakeSaFiles, type FakeAct } from '../../fixtures/fake-lands.js';
import { SA_LAND_ACTS, saRoomId } from '../../rooms.js';
import { saExtractor } from '../assets.js';
import { SA_SURFACE } from '../lands.js';
import { ACT_TEXTURES, drawer, drawnMaps } from './pictures.js';

/* whole pictures are painted: past vitest's 5 s on a loaded machine; not a budget */
vi.setConfig({ testTimeout: 60_000 });

const disc = (...names: string[]) => ({ has: (p: string) => names.includes(p), read: () => new Uint8Array() });
const floor = (x: number, y = 0) => ({ x, z: 0, size: 200, y });
const archive = () => prsLiterals(fakePvm([{ name: 'ground', format: NJD_TEXFMT.TWIDDLED | NJD_TEXFMT.RGB_565, size: 4, texel: () => 0xffff }]));
const inputsWith = (stages: ReadonlyMap<number, readonly FakeAct[]>, archives: readonly string[]) =>
    fakeDisc({ files: { ...fakeSaFiles(stages), ...Object.fromEntries(archives.map(a => [`SONICADV/${a}.PRS`, archive()])) } });
const BEACH = new Map([[1, [[floor(0)], [floor(1000, 50)], [floor(-500)]]]]);

const imageOf = (outputs: readonly AssetOutput[]) => {
    const [one, ...more] = outputs.flatMap(o => (o.kind === 'image' ? [o] : []));
    if (!one || more.length) throw new Error('not one image');
    return one;
};
const locationOf = (outputs: readonly AssetOutput[]): LocationMeta => {
    const found = outputs.flatMap(o => (o.kind === 'location' ? [o.location] : []))[0];
    if (!found) throw new Error('no location');
    return found;
};

describe('drawnMaps', () => {
    it('SA-36: lists the maps whose textures are on the disc, a floor to a part where the act has floors', () => {
        const maps = drawnMaps(disc('SONICADV/BEACH02.PRS', 'SONICADV/HOTSHELTER1.PRS'));
        expect(maps.map(m => m.layer)).toEqual(['emerald-coast.1-1', 'hot-shelter.12-0-1f', 'hot-shelter.12-0-2f', 'hot-shelter.12-0-3f', 'hot-shelter.12-0-4f']);
        expect(new Set(maps.map(m => m.id)).size).toBe(maps.length);
        expect(drawnMaps(undefined)).toEqual([]);
    });

    it('SA-36: names an archive for each act with land of its own', () => {
        /* 27 and 28 are Station Square's other numbers, on 26's land */
        const own = [...SA_LAND_ACTS].filter(([stage]) => stage !== 27 && stage !== 28);
        expect([...ACT_TEXTURES.keys()]).toEqual(own.map(([stage]) => stage).sort((a, b) => a - b));
        for (const [stage, acts] of own) expect(ACT_TEXTURES.get(stage)?.length, `stage ${stage}`).toBe(stage === 38 ? 1 : acts);
    });
});

describe('the pictures', () => {
    it('refuses a map it never listed', () => {
        const memOf = () => {
            throw new Error('no memory read for it');
        };
        expect(() => drawer()('drawn.1-0', memOf, disc())).toThrow('no asset drawn.1-0');
    });

    it("SA-36: a picture is its outline's own layer, the ground where the outline has it", () => {
        const inputs = inputsWith(BEACH, ['BEACH02']);
        const build = saExtractor();
        const image = imageOf(build.buildAsset('drawn.1-1', inputs));
        const layer = locationOf(build.buildAsset('map.emerald-coast', inputs)).map?.layers?.find(l => l.id === image.id);
        if (!layer?.affine) throw new Error('no layer of that name');
        expect(layer.rooms).toEqual([saRoomId(1, 1)]);
        expect(image).toMatchObject({ purpose: 'map', width: 2000, height: 1900 });
        const [a, , tx, , d, tz] = layer.affine;
        const shown = (x: number, z: number) => image.pixels[(Math.round((d * z + tz) * 2) * image.width + Math.round((a * x + tx) * 2)) * 4 + 3];
        /* the floor is 200 across, centred on 1000 */
        expect([shown(1000, 0), shown(905, -95), shown(1095, 95)]).toEqual([255, 255, 255]);
        expect([shown(880, 0), shown(1000, 120)]).toEqual([0, 0]);
    });

    it('SA-36: the Outline, its pins and its layers are the same with the textures there or not', () => {
        const map = (archives: readonly string[]) => saExtractor().buildAsset('map.emerald-coast', inputsWith(BEACH, archives));
        expect(map(['BEACH01', 'BEACH02', 'BEACH03'])).toEqual(map([]));
    });

    it('SA-36: draws none for a map the game leaves mostly bare, nor for a floor an act has not', () => {
        /* kinds only: a failure would print megabytes of pixels */
        const bare = { ...floor(0), flags: SA_SURFACE.solid };
        const mostly = { ...floor(300), size: 50 };
        expect(saExtractor().buildAsset('drawn.0-0', inputsWith(new Map([[0, [[bare, mostly]]]]), ['ADV_EC32'])).map(o => o.kind)).toEqual([]);
        const one = inputsWith(new Map([[12, [[floor(0)], [floor(0)], [floor(0)]]]]), ['HOTSHELTER2']);
        const build = saExtractor();
        /* on the layer the outline has for an act whose ground turns out not to stack */
        const outline = locationOf(build.buildAsset('map.hot-shelter', one)).map?.layers ?? [];
        expect(outline.map(l => l.id)).toContain(imageOf(build.buildAsset('drawn.12-1-1f', one)).id);
        expect(build.buildAsset('drawn.12-1-2f', one).map(o => o.kind)).toEqual([]);
    });

    it('reads the disc once for all its pictures, though the sandbox lists the files anew for each', () => {
        let bytes = 0;
        const inputs = inputsWith(BEACH, ['BEACH01', 'BEACH02']).map(f => ({ ...f, read: (at: number, n: number) => ((bytes += n), f.read(at, n)) }));
        const build = saExtractor();
        build.listAssets([...inputs], 'folder');
        build.buildAsset('drawn.1-0', [...inputs]);
        const first = bytes;
        build.buildAsset('drawn.1-1', [...inputs]);
        /* the second act's textures and light, not the game again */
        expect(bytes - first).toBeLessThan(first / 10);
    });

    it("SA-24: a build draws the player's own place first, outline and pictures, and the rest after every outline", () => {
        const { assets } = saExtractor().listAssets(inputsWith(BEACH, ['BEACH01', 'BEACH02', 'WINDY01']), 'folder');
        const ids = assets.map(a => a.id);
        expect(ids.findIndex(id => id.startsWith('drawn.'))).toBeGreaterThan(ids.filter(id => id.startsWith('map.')).length - 1);
        expect(currentLocationFirst(assets, 'emerald-coast').slice(0, 3).map(a => a.id)).toEqual(['map.emerald-coast', 'drawn.1-0', 'drawn.1-1']);
    });
});
