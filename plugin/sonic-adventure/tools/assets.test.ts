import { selectMapLayer, type FloorplanDrawingOutput, type LocationMeta } from '@mabelguide/sdk';
import { currentLocationFirst } from '@mabelguide/sdk/assets-core';
import { describe, expect, it, vi } from 'vitest';
import { fakeDisc } from '../../dreamcast/fixtures/fake-disc.js';
import { FAKE_BRIDGE, fakeSaFiles, type FakeAct } from '../fixtures/fake-lands.js';
import { ActorNotesFileSchema } from '@mabelguide/sdk';
import { SA_STEPS } from './sets.js';
import { ENEMIES_NOTES_FILE, SA_ENEMIES } from '../enemies.js';
import { SA_LAND_ACTS, saRoomId } from '../rooms.js';
import { SA_STAGES } from '../places.js';
import { mapPlaces, placesWithoutLand, saExtractor } from './assets.js';
import { SA_SURFACE } from './lands.js';
import { GROUND_EDGE, WATER } from './maps.js';
import { SA_GROUND_KINDS } from './placed.js';

/* an act's grid is drawn floor by floor: past vitest's 5 s on a loaded machine (2026-12-23); not a
 * budget */
vi.setConfig({ testTimeout: 60_000 });

const floor = (x: number, y = 0) => ({ x, z: 0, size: 200, y });
const inputsWith = (stages: ReadonlyMap<number, readonly FakeAct[]>) => fakeDisc({ files: fakeSaFiles(stages) });

function build(id: string, stages: ReadonlyMap<number, readonly FakeAct[]>) {
    const outputs = saExtractor().buildAsset(id, inputsWith(stages));
    const location = outputs.flatMap(o => (o.kind === 'location' ? [o.location] : []));
    const floorplans = new Map(outputs.flatMap(o => (o.kind === 'floorplan' ? [[o.id, o.drawing] as const] : [])));
    return { location: location[0], floorplans, outputs };
}
const layersOf = (location: LocationMeta | undefined) => location?.map?.layers ?? [];
const shapes = (d: FloorplanDrawingOutput | undefined) => JSON.stringify(d);

describe('saExtractor', () => {
    it('SA-05: offers a map of every place with land, and says which places have none', () => {
        const list = saExtractor().listAssets(inputsWith(new Map()), 'folder');
        expect(list.assets.map(a => a.id)).toEqual([...mapPlaces().map(p => `map.${p.place.id}`), 'enemies', 'mission-targets', 'icons', 'upgrade-pictures', 'enemy-pictures', 'boss-pictures']);
        expect(list.assets).toContainEqual({ id: 'map.emerald-coast', label: 'Map: Emerald Coast', locations: ['emerald-coast'] });
        expect(list.notes).toEqual(['Sky Chase Act 1: no land to draw (its stage has none), so no map', 'Sky Chase Act 2: no land to draw (its stage has none), so no map']);
    });

    it("SA-24: each map names its own place and nothing else does, so the core builds the player's first", () => {
        const parts = saExtractor().listAssets(inputsWith(new Map()), 'folder').assets;
        for (const { place } of mapPlaces()) {
            expect(parts.filter(p => p.locations?.includes(place.id)).map(p => p.id)).toEqual([`map.${place.id}`]);
            expect(currentLocationFirst(parts, place.id)[0]?.id).toBe(`map.${place.id}`);
        }
        expect(parts.filter(p => !p.locations).map(p => p.id)).toEqual(['enemies', 'mission-targets', 'icons', 'upgrade-pictures', 'enemy-pictures', 'boss-pictures']);
    });

    it('SA-05: every stage the game has land for is on some map; none without is', () => {
        const mapped = mapPlaces().flatMap(p => p.stages);
        expect(mapped.sort((a, b) => a - b)).toEqual([...SA_LAND_ACTS.keys()].sort((a, b) => a - b));
        expect(placesWithoutLand().every(p => [...SA_STAGES].filter(([, q]) => q.id === p.id).every(([s]) => !SA_LAND_ACTS.has(s)))).toBe(true);
    });

    it('SA-05: says when the inputs hold no US disc, and refuses to build', () => {
        const other = fakeDisc({ files: {}, version: 'V1.000' });
        expect(saExtractor().listAssets(other, 'folder')).toEqual({ assets: [], notes: [expect.stringMatching(/no Sonic Adventure US disc/)] });
        expect(() => saExtractor().buildAsset('map.emerald-coast', other)).toThrow(/no Sonic Adventure US disc/);
    });

    it('SA-35: says why a damaged Sonic disc is no use, in the list and the build', () => {
        const damaged = fakeDisc({ files: fakeSaFiles(new Map()) }).map(f => (f.name === 'track03.bin' ? { ...f, size: 17 * 2352 } : f));
        expect(saExtractor().listAssets(damaged, 'folder')).toEqual({ assets: [], notes: [expect.stringMatching(/no Sonic Adventure US disc.*couldn't read disc.gdi: sector \d+ is past the end of track03.bin/)] });
        expect(() => saExtractor().buildAsset('map.emerald-coast', damaged)).toThrow(/couldn't read disc.gdi/);
    });

    it("SA-05: draws an action stage's acts as layers, each on the act's own room", () => {
        const { location, floorplans } = build('map.emerald-coast', new Map([[1, [[floor(0)], [floor(1000, 50)], [floor(-500)]]]]));
        expect(location?.name).toBe('Emerald Coast');
        expect(layersOf(location).map(l => [l.id, l.name, l.rooms, l.svg])).toEqual([
            ['emerald-coast.1-0', 'Act 1', [saRoomId(1, 0)], 'maps/emerald-coast.1-0.svg'],
            ['emerald-coast.1-1', 'Act 2', [saRoomId(1, 1)], 'maps/emerald-coast.1-1.svg'],
            ['emerald-coast.1-2', 'Act 3', [saRoomId(1, 2)], 'maps/emerald-coast.1-2.svg'],
        ]);
        expect([...floorplans.keys()]).toEqual(layersOf(location).map(l => l.id));
        expect(shapes(floorplans.get('emerald-coast.1-0'))).not.toBe(shapes(floorplans.get('emerald-coast.1-1')));
    });

    it('SA-05: puts each act sharing land with another on that layer, as one more room', () => {
        const square = [floor(0)];
        const stations = new Map<number, FakeAct[]>([
            [26, [square, [floor(900)], [floor(1800)], [floor(2700)], [floor(3600)], [floor(4500)]]],
            [27, [0, 1, 2, 3, 4, 5].map(act => ({ stage: 26, act }))],
            /* the third number's first area is land of its own */
            [28, [[floor(-900)], ...[1, 2, 3, 4, 5].map(act => ({ stage: 26, act }))]],
        ]);
        const layers = layersOf(build('map.station-square', stations).location);
        expect(layers.map(l => [l.name, l.rooms])).toEqual([
            ['Area 1', [saRoomId(26, 0), saRoomId(27, 0)]],
            ...[1, 2, 3, 4, 5].map(act => [`Area ${act + 1}`, [26, 27, 28].map(stage => saRoomId(stage, act))]),
            ['Area 1', [saRoomId(28, 0)]],
        ]);
        const sand = layersOf(build('map.sand-hill', new Map([[38, [[floor(0)], 0]]])).location);
        expect(sand.map(l => [l.name, l.rooms])).toEqual([['Sand Hill', [saRoomId(38, 0), saRoomId(38, 1)]]]);
    });

    it('SA-05: draws water under the ground, and leaves out what the player cannot stand on', () => {
        /* a sea far wider than the stage: drawn only within the stage's frame */
        const water = { ...floor(0, -10), size: 200_000, flags: SA_SURFACE.water };
        const decor = { ...floor(5000), flags: SA_SURFACE.drawn };
        /* water the player stands on (solid too) is ground, not water */
        const shallows = { ...floor(0), flags: SA_SURFACE.water | SA_SURFACE.solid };
        const onlyShallows = shapes(build('map.hedgehog-hammer', new Map([[0, [[shallows]]]])).floorplans.get('hedgehog-hammer.0-0'));
        expect(onlyShallows).not.toContain(WATER);
        expect(onlyShallows).toContain(GROUND_EDGE);
        const { floorplans } = build('map.hedgehog-hammer', new Map([[0, [[floor(0), water, decor]]]]));
        const drawn = shapes(floorplans.get('hedgehog-hammer.0-0'));
        expect(drawn).toContain(WATER);
        const without = shapes(build('map.hedgehog-hammer', new Map([[0, [[floor(0), decor]]]])).floorplans.get('hedgehog-hammer.0-0'));
        expect(without).not.toContain(WATER);
        expect(without).toBe(shapes(build('map.hedgehog-hammer', new Map([[0, [[floor(0)]]]])).floorplans.get('hedgehog-hammer.0-0')));
    });

    it("SA-05: draws the ground an act's code places with its land, framed with it", () => {
        /* the same land in the first act, which has the bridge, and in the second */
        const { location } = build('map.emerald-coast', new Map([[1, [[floor(0)], [floor(0)], [floor(0)]]]]));
        const [first, second] = layersOf(location).map(l => l.affine);
        if (!first || !second) throw new Error('no frames');
        const right = FAKE_BRIDGE.x + FAKE_BRIDGE.length + FAKE_BRIDGE.endSize / 2;
        const u = (affine: readonly number[], x: number) => (affine[0] ?? 0) * x + (affine[2] ?? 0);
        const width = 1000;
        expect(u(first, right)).toBeLessThanOrEqual(width);
        expect(u(second, right)).toBeGreaterThan(width);
    });

    it("SA-05: draws the ground an act's set file places with its land", () => {
        const pier = SA_GROUND_KINDS.find(k => k.stage === 1);
        if (!pier) throw new Error('no pier');
        const land = new Map([[1, [[floor(0)], [floor(0)], [floor(0)]]]]);
        const place = (x: number) => ({ stage: 1, act: 1, steps: [pier.step], files: { 'SONICADV/SET0101S.BIN': [{ kind: 0, pos: [x, 0, 0] as [number, number, number], ang: [0, 0, 0] as [number, number, number] }] } });
        const affineWith = (x: number) => layersOf(saExtractor().buildAsset('map.emerald-coast', fakeDisc({ files: fakeSaFiles(land, [place(x)]) })).flatMap(o => (o.kind === 'location' ? [o.location] : []))[0])[1]?.affine;
        /* one within the land leaves its frame; one far off widens it */
        expect(affineWith(0)).toEqual(layersOf(build('map.emerald-coast', land).location)[1]?.affine);
        expect(affineWith(2000)?.[0]).toBeLessThan(affineWith(0)?.[0] ?? 0);
    });

    it('SA-05: refuses an act with land but no ground to draw, and one the disc gives no land', () => {
        const wall = { ...floor(0), flags: SA_SURFACE.drawn };
        expect(() => build('map.hedgehog-hammer', new Map([[0, [[wall]]]]))).toThrow(/no ground to draw/);
        expect(() => build('map.emerald-coast', new Map([[1, [[floor(0)]]]]))).toThrow(/act 1 has no land/);
    });
});

describe('floors', () => {
    const HOT_SHELTER = 12;
    /* the first act's hall under a room, its second one floor, its third three */
    const stages = new Map([[HOT_SHELTER, [[floor(0), floor(0, 150)], [floor(0)], [floor(0), floor(0, 150), floor(0, 300)]]]]);
    const boxes = {
        stage: HOT_SHELTER,
        act: 0,
        steps: [SA_STEPS.itemBox, SA_STEPS.itemBoxAir],
        /* on the hall's floor, on the room's, and floating over the room's */
        files: { 'SONICADV/SET1200S.BIN': [{ kind: 0, pos: [10, 0, 0] as [number, number, number] }, { kind: 0, pos: [20, 150, 0] as [number, number, number] }, { kind: 1, pos: [30, 200, 0] as [number, number, number] }] },
    };
    const outputs = saExtractor().buildAsset('map.hot-shelter', fakeDisc({ files: fakeSaFiles(stages, [boxes]) }));
    const map = outputs.flatMap(o => (o.kind === 'location' && o.location.map ? [o.location.map] : []))[0];
    if (!map) throw new Error('no map');

    it('SA-20: gives an indoor act whose floors stack a layer a floor, the top first, and any other act one', () => {
        const [one, two, three] = [0, 1, 2].map(act => [saRoomId(HOT_SHELTER, act)]);
        expect(map.layers.map(l => [l.id, l.name, l.levels, l.rooms])).toEqual([
            ['hot-shelter.12-0-2f', 'Act 1, 2F', ['Hot Shelter', 'Act 1', '2F'], one],
            ['hot-shelter.12-0-1f', 'Act 1, 1F', ['Hot Shelter', 'Act 1', '1F'], one],
            ['hot-shelter.12-1', 'Act 2', undefined, two],
            ['hot-shelter.12-2-3f', 'Act 3, 3F', ['Hot Shelter', 'Act 3', '3F'], three],
            ['hot-shelter.12-2-2f', 'Act 3, 2F', ['Hot Shelter', 'Act 3', '2F'], three],
            ['hot-shelter.12-2-1f', 'Act 3, 1F', ['Hot Shelter', 'Act 3', '1F'], three],
        ]);
        expect(new Set(map.layers.map(l => l.priority)).size).toBe(map.layers.length);
        expect(outputs.flatMap(o => (o.kind === 'floorplan' ? [`maps/${o.id}.svg`] : [])).sort()).toEqual(map.layers.map(l => l.svg).sort());
    });

    it("SA-20: shows the player the floor their height is on, and the lowest past the act's bottom", () => {
        const shown = (act: number, y: number) => selectMapLayer(map, { x: 0, y, z: 0, headingDeg: 0, roomId: saRoomId(HOT_SHELTER, act) }, null, 0).layerId;
        expect([0, 60, 150, 190].map(y => shown(0, y))).toEqual(['hot-shelter.12-0-1f', 'hot-shelter.12-0-1f', 'hot-shelter.12-0-2f', 'hot-shelter.12-0-2f']);
        expect([0, 150, 300].map(y => shown(2, y))).toEqual(['hot-shelter.12-2-1f', 'hot-shelter.12-2-2f', 'hot-shelter.12-2-3f']);
        expect([shown(1, 0), shown(1, 5000)]).toEqual(['hot-shelter.12-1', 'hot-shelter.12-1']);
        expect([shown(0, -20_000), shown(2, -20_000)]).toEqual(['hot-shelter.12-0-1f', 'hot-shelter.12-2-1f']);
    });

    it('SA-20: puts each pin on its own floor alone', () => {
        const pinned = map.layers.map(l => l.landmarks.filter(p => p.category !== undefined).map(p => p.world[0]));
        expect(pinned).toEqual([[20, 30], [10], [], [], [], []]);
    });

    it('SA-20: leaves an act that climbs in the open one layer, however its roads cross', () => {
        const SPEED_HIGHWAY = 4;
        const crossing = [floor(0), floor(0, 150)];
        const layers = layersOf(build('map.speed-highway', new Map([[SPEED_HIGHWAY, [crossing, [floor(0)], [floor(0)]]]])).location);
        expect(layers.map(l => [l.name, l.yRange])).toEqual([['Act 1', undefined], ['Act 2', undefined], ['Act 3', undefined]]);
    });

    it('SA-20: names the floors of a place with one act by the floor alone', () => {
        const layers = layersOf(build('map.e-101-beta', new Map([[24, [[floor(0), floor(0, 150)]]]])).location);
        expect(layers.map(l => [l.id, l.name, l.levels])).toEqual([
            ['e-101-beta.24-0-2f', '2F', ['E-101 Beta', '2F']],
            ['e-101-beta.24-0-1f', '1F', ['E-101 Beta', '1F']],
        ]);
    });
});

describe('the pins', () => {
    it("SA-07: pins each act's layer from the disc's set files", () => {
        const files = fakeSaFiles(new Map([[1, [[floor(0)], [floor(10)], [floor(20)]]]]), [
            {
                stage: 1,
                act: 1,
                steps: [SA_STEPS.itemBox],
                files: { 'SONICADV/SET0101S.BIN': [{ kind: 0, pos: [3, 4, 5], scl: [2, 0, 0] }] },
            },
        ]);
        const inputs = fakeDisc({ files });
        let reads = 0;
        const counted = inputs.map(f => ({ ...f, read: (offset: number, length: number) => (reads++, f.read(offset, length)) }));
        const run = saExtractor();
        const outputs = run.buildAsset('map.emerald-coast', counted);
        /* a second build in the run reads nothing again, the set file included */
        const once = reads;
        run.buildAsset('map.emerald-coast', counted);
        expect(reads).toBe(once);
        const layers = outputs.flatMap(o => (o.kind === 'location' ? (o.location.map?.layers ?? []) : []));
        const pinned = layers.map(l => (l.landmarks ?? []).filter(p => p.category !== undefined));
        expect(pinned).toEqual([[], [{ id: 'item-boxes_1-1_0', world: [3, 4, 5], label: '5 rings', category: 'item-boxes', context: 'In an item box.' }], []]);
    });
});

describe('one run', () => {
    it('reads the boot file and each module once for all the maps it builds', () => {
        const inputs = inputsWith(new Map([[1, [[floor(0)], [floor(10)], [floor(20)]]], [2, [[floor(0)], [floor(10)], [floor(20)]]]]));
        let reads = 0;
        const counted = inputs.map(f => ({ ...f, read: (offset: number, length: number) => (reads++, f.read(offset, length)) }));
        const run = saExtractor();
        run.listAssets(counted, 'folder');
        run.buildAsset('map.emerald-coast', counted);
        const once = reads;
        run.buildAsset('map.emerald-coast', counted);
        expect(reads).toBe(once);
        run.buildAsset('map.windy-valley', counted);
        /* Windy Valley's module only */
        expect(reads).toBe(once + 1);
    });
});

describe("Ref's Enemies", () => {
    it('SA-09: builds the notes file the pack reads, naming each enemy a set file places', () => {
        const rhinotank = SA_ENEMIES.find(e => e.name === 'Rhinotank');
        if (!rhinotank) throw new Error('no Rhinotank');
        const steps = rhinotank.steps.map(s => s.step);
        const files = fakeSaFiles(new Map([[1, [[floor(0)], [floor(10)], [floor(20)]]]]), [
            { stage: 1, act: 2, steps, files: { 'SONICADV/SET0102S.BIN': [{ kind: 0, pos: [0, 0, 0] }] } },
        ]);
        const outputs = saExtractor().buildAsset('enemies', fakeDisc({ files }));
        expect(outputs.map(o => o.kind)).toEqual(['notes']);
        const [out] = outputs;
        if (out?.kind !== 'notes') throw new Error('no notes');
        expect(`notes/${out.id}.json`).toBe(ENEMIES_NOTES_FILE);
        const notes = ActorNotesFileSchema.parse(JSON.parse(out.json));
        expect(Object.keys(notes.actors)).toEqual(['rhinotank']);
        expect(notes.actors['rhinotank']?.where).toEqual(['Emerald Coast']);
    });
});
