import { append, type AssetList, type AssetOutput, type InputFile, type MapLayer } from '@mabelguide/sdk';
import type { AssetExtractor } from '@mabelguide/sdk/plugin';
import { findDisc, type Disc } from '../../dreamcast/disc.js';
import { memoryOf, type Memory } from '../../dreamcast/memory.js';
import { decompressPrs } from '../../dreamcast/prs.js';
import { SA_STAGES, type SaPlace } from '../places.js';
import { actName, SA_LAND_ACTS, saRoomId } from '../rooms.js';
import { actFloors, hasFloors } from './floors.js';
import { landTableOf, readLand, SA_BOOT_ORIGIN, SA_LAND_MODULES } from './lands.js';
import { actLayer, actMap, placeLocation } from './maps.js';
import { ENEMIES_ASSET } from '../enemies.js';
import { enemyNotes, enemyStages } from './bestiary.js';
import { placedGround } from './placed.js';
import { actPins, type SetFiles } from './pins.js';
import { missionTargetLabels, readMissionTimes } from './targets.js';
import { buildIcons, SA_HUD_PVM } from './icons.js';
import { drawer, DRAWN, drawnMaps } from './drawn/pictures.js';
import { buildBossPictures, buildEnemyPictures, buildUpgradePictures } from './pictures.js';

/*
 * Sonic Adventure's maps, built in the core's sandbox from the player's own disc (the US disc's
 * `.gdi` and its tracks): one asset a place, a layer an act, each drawn from the act's land and
 * pinned from its set files; Ref's Enemies, the enemies each place's set files place; and the
 * stage missions' A target times, as their A steps' text; the HUD's ring and heads, as icons; and
 * pictures of the upgrades, the emblem, the enemies and the bosses, drawn from their models.
 * Nothing here is committed: the drawings and their frames are the disc's (data-licensing.md).
 */

export const SA_PRODUCT = 'MK-51000';
export const SA_VERSION = 'V1.005';
const BOOT_FILE = '1ST_READ.BIN';
const MAP = 'map.';
/* the stage missions' A steps with their target times (targets.ts), a labels output of its
 * own, so a failure there leaves the maps built */
export const TARGETS_ASSET = 'mission-targets';
/* the HUD's pictures (icons.ts), an asset of their own too */
export const ICONS_ASSET = 'icons';
/* the pictures of what the game draws as models (pictures.ts): Inventory's, then Ref's */
export const UPGRADES_ASSET = 'upgrade-pictures';
export const ENEMY_PICTURES_ASSET = 'enemy-pictures';
export const BOSS_PICTURES_ASSET = 'boss-pictures';

const noDisc = (inputs: readonly InputFile[], unread: readonly string[]): string =>
    `no Sonic Adventure US disc (${SA_PRODUCT} ${SA_VERSION}) as a .gdi with its tracks among ${inputs.length} files${unread.length ? `; couldn't read ${unread.join('; ')}` : ''}`;

/** Each place with land, by its location id, and the stages that are it. */
export function mapPlaces(): Array<{ place: SaPlace; stages: number[] }> {
    const byId = new Map<string, { place: SaPlace; stages: number[] }>();
    for (const [stage, place] of SA_STAGES) {
        if (!SA_LAND_ACTS.has(stage)) continue;
        const entry = byId.get(place.id) ?? { place, stages: [] };
        entry.stages.push(stage);
        byId.set(place.id, entry);
    }
    return [...byId.values()];
}

/** The places with no land to draw, for the build's notes. */
export function placesWithoutLand(): SaPlace[] {
    const drawn = new Set(mapPlaces().map(p => p.place.id));
    return [...new Map([...SA_STAGES.values()].filter(p => !drawn.has(p.id)).map(p => [p.id, p])).values()];
}

/** One layer to draw: a land table, and every stage and act whose land it is. */
export interface PlaceLayer {
    readonly mem: Memory;
    readonly table: number;
    /** the first stage and act naming it, which names the layer */
    readonly stage: number;
    readonly act: number;
    readonly rooms: number[];
}

/** A place's layers: one per land table its stages' acts name, in stage and act order. An act
 * whose land another's is (Station Square's three numbers, Sand Hill's two acts) is a room of
 * that layer. */
export function placeLayers(memOf: (stage: number) => Memory, place: SaPlace, stages: readonly number[]): PlaceLayer[] {
    const byTable = new Map<string, PlaceLayer>();
    for (const stage of stages) {
        const mem = memOf(stage);
        for (let act = 0; act < (SA_LAND_ACTS.get(stage) ?? 0); act++) {
            const table = landTableOf(mem, stage, act);
            if (table === undefined) throw new Error(`${place.name}: stage ${stage} act ${act} has no land on this disc`);
            const key = `${SA_LAND_MODULES.get(stage)?.file}:${table}`;
            const known = byTable.get(key);
            if (known) known.rooms.push(saRoomId(stage, act));
            else byTable.set(key, { mem, table, stage, act, rooms: [saRoomId(stage, act)] });
        }
    }
    return [...byTable.values()];
}

/** A place's map: a floorplan and a layer for each of its lands, or for each floor of one whose
 * floors stack, the top floor first; pinned from the set files of the act that names it, each pin
 * on its floor; and the location naming them. */
export function buildPlaceMap(memOf: (stage: number) => Memory, files: SetFiles, place: SaPlace, stages: readonly number[]): AssetOutput[] {
    const all = placeLayers(memOf, place, stages);
    const outputs: AssetOutput[] = [];
    const layers: MapLayer[] = [];
    let priority = 0;
    for (const { mem, table, stage, act, rooms } of all) {
        const id = `${place.id}.${stage}-${act}`;
        const actLabel = all.length === 1 ? '' : actName(stage, act);
        const land = [...readLand(mem, table), ...placedGround(mem, stage, act, files)];
        const pins = actPins(mem, stage, act, files);
        const stacked = hasFloors(stage, act) ? actFloors(land) : undefined;
        if (stacked) {
            /* the lowest floor first in priority: it's where a fall past the act's end is shown */
            const floors = stacked.floors.map(({ name, map, yRange }, i): MapLayer => {
                const floorId = `${id}-${i + 1}f`;
                outputs.push({ kind: 'floorplan', id: floorId, drawing: map.drawing });
                const levels = [place.name, actLabel, name].filter(l => l !== '');
                const spec = { id: floorId, name: levels.slice(1).join(', '), rooms, levels, yRange };
                return actLayer(spec, map, ++priority, pins.filter(p => stacked.floorAt(p.world) === i));
            });
            append(layers, floors.reverse());
            continue;
        }
        const name = actLabel || place.name;
        const map = actMap(land);
        if (!map) throw new Error(`${place.name}: ${name} has no ground to draw`);
        outputs.push({ kind: 'floorplan', id, drawing: map.drawing });
        layers.push(actLayer({ id, name, rooms }, map, ++priority, pins));
    }
    outputs.push({ kind: 'location', id: place.id, location: placeLocation(place.name, layers) });
    return outputs;
}

/** RAM as the game has it in each stage, the boot file and every module read from the disc once:
 * the boot file, and the stage's module where `splits.txt` loads it; and the set files, each
 * read once too. */
function memoriesOf(disc: Disc): { bootMem: () => Memory; memOf: (stage: number) => Memory; files: SetFiles } {
    const boot = { name: BOOT_FILE, origin: SA_BOOT_ORIGIN, data: disc.read(BOOT_FILE) };
    const byModule = new Map<string, Memory>();
    const setFiles = new Map<string, Uint8Array>();
    const files: SetFiles = {
        has: path => disc.files.has(path),
        read: path => {
            const data = setFiles.get(path) ?? disc.read(path);
            /* the small files only (sets, lights): a land's textures are megabytes, and wanted once */
            if (path.endsWith('.BIN')) setFiles.set(path, data);
            return data;
        },
    };
    const memOf = (stage: number): Memory => {
        const module = SA_LAND_MODULES.get(stage);
        if (!module) throw new Error(`stage ${stage} has no module with land`);
        const known = byModule.get(module.file);
        if (known) return known;
        const mem = memoryOf([boot, { name: module.file, origin: module.origin, data: decompressPrs(disc.read(module.file)) }]);
        /* the latest two, or a run of every map ends up holding every stage of the game */
        for (const old of [...byModule.keys()].slice(0, -1)) byModule.delete(old);
        byModule.set(module.file, mem);
        return mem;
    };
    return { bootMem: () => memoryOf([boot]), memOf, files };
}

/** One run's extractor: the disc found and each module unpacked once for all its maps (a
 * sandbox reads a file at most three times its size). */
export function saExtractor(): AssetExtractor {
    type Found = { kind: 'found'; disc: ReturnType<typeof memoriesOf> & { draw: ReturnType<typeof drawer> } } | { kind: 'missing'; why: string };
    let last: { inputs: readonly InputFile[]; found: Found } | undefined;
    const memoriesFor = (inputs: readonly InputFile[]): Found => {
        /* the sandbox lists the same files anew for each asset */
        if (last?.inputs.length !== inputs.length || !inputs.every((f, i) => f === last?.inputs[i])) {
            const search = findDisc(inputs, SA_PRODUCT, SA_VERSION);
            last = { inputs, found: search.kind === 'found' ? { kind: 'found', disc: { ...memoriesOf(search.disc), draw: drawer() } } : { kind: 'missing', why: noDisc(inputs, search.unread) } };
        }
        return last.found;
    };
    return {
        listAssets(inputs: readonly InputFile[]): AssetList {
            const found = memoriesFor(inputs);
            if (found.kind === 'missing') return { assets: [], notes: [found.why] };
            return {
                /* each map names its place, so the core builds the player's own first (its MAP-51) */
                assets: [
                    ...mapPlaces().map(({ place }) => ({ id: `${MAP}${place.id}`, label: `Map: ${place.name}`, locations: [place.id] })),
                    /* after every outline, but for the player's own place's */
                    ...drawnMaps(found.disc.files).map(({ id, label, place }) => ({ id, label, locations: [place] })),
                    { id: ENEMIES_ASSET, label: 'Ref: Enemies' },
                    { id: TARGETS_ASSET, label: 'Missions: A target times' },
                    { id: ICONS_ASSET, label: "Icons: the HUD's ring and heads" },
                    { id: UPGRADES_ASSET, label: 'Icons: upgrades and the emblem' },
                    { id: ENEMY_PICTURES_ASSET, label: 'Ref: enemy pictures' },
                    { id: BOSS_PICTURES_ASSET, label: 'Ref: boss pictures' },
                ],
                notes: placesWithoutLand().map(p => `${p.name}: no land to draw (its stage has none), so no map`),
            };
        },
        buildAsset(id: string, inputs: readonly InputFile[]): AssetOutput[] {
            const found = memoriesFor(inputs);
            if (found.kind === 'missing') throw new Error(found.why);
            const { disc } = found;
            if (id === ENEMIES_ASSET) {
                const notes = enemyNotes(enemyStages(disc.memOf, disc.files, SA_LAND_ACTS));
                return [{ kind: 'notes', id: ENEMIES_ASSET, json: JSON.stringify(notes) }];
            }
            if (id.startsWith(DRAWN)) return disc.draw(id, disc.memOf, disc.files);
            if (id === TARGETS_ASSET) return [{ kind: 'labels', id, missions: missionTargetLabels(readMissionTimes(disc.bootMem())) }];
            if (id === ICONS_ASSET) return buildIcons(disc.bootMem(), decompressPrs(disc.files.read(SA_HUD_PVM)));
            const pictures = { memOf: disc.memOf, bootMem: disc.bootMem, read: (p: string) => disc.files.read(p) };
            if (id === UPGRADES_ASSET) return buildUpgradePictures(pictures);
            if (id === ENEMY_PICTURES_ASSET) return buildEnemyPictures(pictures);
            if (id === BOSS_PICTURES_ASSET) return buildBossPictures(pictures);
            const place = mapPlaces().find(p => `${MAP}${p.place.id}` === id);
            if (!place) throw new Error(`no asset ${id}`);
            return buildPlaceMap(disc.memOf, disc.files, place.place, place.stages);
        },
    };
}
