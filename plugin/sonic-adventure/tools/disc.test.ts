import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { memoryOf, type Memory } from '../../dreamcast/memory.js';
import { collisionTriangles, type Triangle, type Vec3 } from '../../dreamcast/ninja.js';
import { decompressPrs } from '../../dreamcast/prs.js';
import { SA_LAND_ACTS, SA_STAGE_ACTS } from '../rooms.js';
import type { MapLandmark } from '@mabelguide/sdk';
import { SA_CHARACTERS, type SaCharacter } from '../source.js';
import { buildPlaceMap, mapPlaces } from './assets.js';
import { actPins, type SetFiles } from './pins.js';
import { cellColumns, stackedLevels } from '../../map/raster.js';
import { actFloors, HEADROOM, SA_FLOOR_ACTS } from './floors.js';
import { groundOf } from './maps.js';
import { placedGround, SA_BRIDGE, SA_GROUND_KINDS, SA_PIT, SA_PLACED_PIECES } from './placed.js';
import { lastStoryFileOf, objectSteps, readSet, SA_OBJECT_LISTS, SA_STEPS, setFileName, setFilesOf } from './sets.js';
import { eventFlag, SA_LAST_STORY_FLAG, SA_UPGRADES } from '../pins.js';
import { bossPictureId, SA_BOSSES } from '../bosses.js';
import { enemyPictureId, SA_ENEMIES, SA_ENEMY_FILTERS } from '../enemies.js';
import { enemyNotes, enemyStages } from './bestiary.js';
import { SA_BOSS_TASKS, SA_SYMBOLS } from '../addresses.js';
import { emblemStages, storyStages, type SaStoryCharacter } from '../progress.js';
import { landTableOf, readLand, type LandPiece, SA_BOOT_ORIGIN, SA_LAND_MODULES, SA_STAGE_COUNT, SA_SURFACE } from './lands.js';
import { actorFilterEntryProblems, checkMissionLabels, evaluate, isValidAssetOutput, type GameState } from '@mabelguide/sdk';
import { readPvm } from '../../dreamcast/pvr.js';
import { SA_ICON_IDS, SA_PICTURE_ICON_IDS } from '../icons.js';
import { paintScene, sceneOf, worthDrawing } from './drawn/act.js';
import { ACT_TEXTURES, drawnMaps } from './drawn/pictures.js';
import { HEAD } from './drawn/painter.js';
import { Textures } from './drawn/textures.js';
import { usedSpots } from './drawn/used.js';
import { EXIT_STEP_LIST } from './exits.js';
import { buildBossPictures, buildEnemyPictures, buildUpgradePictures } from './pictures.js';
import { buildIcons, HUD_LIVES, readSpriteCut, SA_FIELD_LABEL_SPRITE, SA_HUD_PVM, SA_HUD_SPRITE } from './icons.js';
import { saPack } from '../pack.js';
import { missionTargetLabels, MISSION_TIME_ROWS, readMissionTimes } from './targets.js';

/* On the player's own disc's files (SONIC_ADVENTURE_FILES, .env.local.example): skipped
 * otherwise. Expectations come from the disc at test time, none written here. */
const FOLDER = process.env.SONIC_ADVENTURE_FILES;
const BUILD_ALL_MS = 600_000;
/* texture.c's CON_REGULAR_LATIN (TEXT_1, the start of its US rodata: config/us/1st_read/splits.txt,
 * offsets/us/src/system/texture.txt), and hud.c's HUD_LABELS, the TIME and ring labels' sprite */
const CON_REGULAR_LATIN = 0x8c159e38;
const HUD_LABELS = 11;
/* the clock's frames a second, and below what it can show (hud.c stops its minutes at 99) */
const FRAMES_PER_SECOND = 60;
const CLOCK_MAX_FRAMES = 100 * 60 * FRAMES_PER_SECOND - 1;

/* The menus' module and the Emblem Results page's tables in it, from the decomp's US config:
 * advertise/splits.txt (the module's origin; emblem_view.c's data from 0x8c95ef04) and
 * offsets/us/modules/advertise/emblem_view.txt (emblem_pages 0xfd0 into that data, 320 bytes). */
const ADVERTISE = { file: 'SONICADV/ADVERTISE.PRS', origin: 0x8c900000 };
const EMBLEM_PAGES = 0x8c95ef04 + 0xfd0;
const EMBLEM_PAGE_COUNT = 10;
/* struct emblem_page (32 bytes): items at 8, count at 12; struct emblem_item (20 bytes): flags,
 * story, stage, number, x, y */
const PAGE_BYTES = 32;
const ITEM_BYTES = 20;
const ITEM_EMBLEM = 0x04;
const ITEM_NUMBERED = 0x02;
const ITEM_RELATIVE = 0x10;
/* advertise/wheel.h's enum wheel_story: Big before E-102 */
const WHEEL_STORIES: readonly SaStoryCharacter[] = ['sonic', 'tails', 'knuckles', 'amy', 'big', 'e-102'];

/** Each story's stages, in the order its Emblem Results page draws them, row by row. An item's
 * place is its own x and y, or, flagged relative, that far from the item before it. */
function emblemPageStages(mem: Memory): Map<SaStoryCharacter, number[]> {
    const byStory = new Map<SaStoryCharacter, Array<{ stage: number; x: number; y: number }>>();
    for (let page = 0; page < EMBLEM_PAGE_COUNT; page++) {
        const at = EMBLEM_PAGES + page * PAGE_BYTES;
        const items = mem.u32(at + 8);
        const count = mem.s32(at + 12);
        let x = 0;
        let y = 0;
        for (let i = 0; i < count; i++) {
            const item = items + i * ITEM_BYTES;
            const flags = mem.u8(item);
            const dx = mem.f32(item + 8);
            const dy = mem.f32(item + 12);
            x = flags & ITEM_RELATIVE ? x + dx : dx;
            y = flags & ITEM_RELATIVE ? y + dy : dy;
            if (!(flags & ITEM_EMBLEM) || flags & ITEM_NUMBERED) continue;
            const story = WHEEL_STORIES[mem.u8(item + 1)];
            if (story === undefined) throw new Error(`page ${page}: item ${i} names story ${mem.u8(item + 1)}`);
            let slots = byStory.get(story);
            if (!slots) byStory.set(story, (slots = []));
            const stage = mem.s16(item + 2);
            /* a stage's three emblems sit side by side: its first places it */
            if (!slots.some(s => s.stage === stage)) slots.push({ stage, x, y });
        }
    }
    return new Map([...byStory].map(([story, slots]) => [story, slots.sort((a, b) => a.y - b.y || a.x - b.x).map(s => s.stage)]));
}

/* The trial menu's lists, each story's action stages: the decomp's US advertise symbols
 * (trial_stage_lists, by enum wheel_story) and advertise/trial.h's structs: struct trial_stages
 * (8 bytes) points at its entries and gives their count at 4; struct trial_stage (2 bytes) is a
 * stage and an act. */
const TRIAL_STAGE_LISTS = 0x8c90ebb4;
const TRIAL_LIST_BYTES = 8;
const TRIAL_STAGE_BYTES = 2;
const FIRST_BOSS_STAGE = 15;
/* how far into the ground a thing on it may be placed */
const PIN_SINK = 5;

/** Each story's action stages, in its trial list's order. */
function trialStageLists(mem: Memory): Map<SaStoryCharacter, number[]> {
    return new Map(
        WHEEL_STORIES.map((story, i) => {
            const at = TRIAL_STAGE_LISTS + i * TRIAL_LIST_BYTES;
            const stages = mem.u32(at);
            return [story, Array.from({ length: mem.u8(at + 4) }, (_, n) => mem.u8(stages + n * TRIAL_STAGE_BYTES))];
        }),
    );
}

function stageMemory(folder: string, stage: number): Memory {
    const boot = { name: '1ST_READ.BIN', origin: SA_BOOT_ORIGIN, data: fs.readFileSync(path.join(folder, '1ST_READ.BIN')) };
    const module = SA_LAND_MODULES.get(stage);
    if (!module) return memoryOf([boot]);
    const file = path.join(folder, module.file.replace('/', '_'));
    return memoryOf([boot, { name: module.file, origin: module.origin, data: decompressPrs(fs.readFileSync(file)) }]);
}

type Spot = readonly [number, number];
/** How far an object's triangles reach from where it stands, seen from above. */
const reachOf = (triangles: readonly Triangle[]): number => Math.max(...triangles.flat().map(v => Math.hypot(v.x, v.z)));

/** A triangle's height at a spot seen from above, or undefined beside it. */
function heightAt([a, b, c]: Triangle, x: number, z: number): number | undefined {
    const d = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
    if (d === 0) return undefined;
    const wb = ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / d;
    const wc = ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / d;
    return wb < 0 || wc < 0 || wb + wc > 1 ? undefined : a.y + wb * (b.y - a.y) + wc * (c.y - a.y);
}

/** The disc's files as the folder holds them, `SONICADV/X.BIN` saved as `SONICADV_X.BIN`. */
function folderFiles(folder: string): SetFiles {
    const at = (p: string) => path.join(folder, p.replace('/', '_'));
    return { has: p => fs.existsSync(at(p)), read: p => new Uint8Array(fs.readFileSync(at(p))) };
}

function allPins(folder: string): MapLandmark[] {
    return mapPlaces().flatMap(({ place, stages }) =>
        buildPlaceMap(stage => stageMemory(folder, stage), folderFiles(folder), place, stages).flatMap(o =>
            o.kind === 'location' ? (o.location.map?.layers ?? []).flatMap(l => l.landmarks ?? []) : [],
        ),
    );
}

/* the largest circle a triangle holds, its radius */
function inradius(p: ReadonlyArray<readonly [number, number]>): number {
    const [[ax, ay] = [0, 0], [bx, by] = [0, 0], [cx, cy] = [0, 0]] = p;
    const sides = Math.hypot(bx - ax, by - ay) + Math.hypot(cx - bx, cy - by) + Math.hypot(ax - cx, ay - cy);
    return Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / (sides || 1);
}

/* how far a point is from a triangle, 0 inside it */
function distance(p: ReadonlyArray<readonly [number, number]>, x: number, y: number): number {
    let [inside, outside, best] = [true, true, Infinity];
    for (let i = 0; i < 3; i++) {
        const [ax, ay] = p[i] ?? [0, 0];
        const [bx, by] = p[(i + 1) % 3] ?? [0, 0];
        const side = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
        if (side < 0) inside = false;
        if (side > 0) outside = false;
        const along = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
        best = Math.min(best, Math.hypot(x - ax - along * (bx - ax), y - ay - along * (by - ay)));
    }
    return inside || outside ? 0 : best;
}

describe.runIf(FOLDER)("Sonic Adventure's own disc", () => {
    const folder = FOLDER ?? '';

    /* unpacks every stage's module: past vitest's 5 s on a loaded machine (2026-12-21), so it names
     * the build's room; not a budget */
    it('SA-05: has land for exactly the acts the pack maps, each readable', { timeout: BUILD_ALL_MS }, () => {
        const withLand = new Map<number, number>();
        for (let stage = 0; stage < SA_STAGE_COUNT; stage++) {
            const mem = stageMemory(folder, stage);
            for (let act = 0; act < SA_STAGE_ACTS; act++) {
                const table = landTableOf(mem, stage, act);
                if (table === undefined) continue;
                /* world_lands names Sky Chase's land, the sky: no ground, so no map */
                if (!SA_LAND_MODULES.has(stage)) continue;
                expect(readLand(mem, table).length, `stage ${stage} act ${act}`).toBeGreaterThan(0);
                withLand.set(stage, act + 1);
            }
        }
        expect(withLand).toEqual(SA_LAND_ACTS);
    });

    /* not a budget: room for a loaded machine to draw 85 acts */
    it('SA-05: draws every place with land', { timeout: BUILD_ALL_MS }, () => {
        for (const { place, stages } of mapPlaces()) {
            const outputs = buildPlaceMap(stage => stageMemory(folder, stage), folderFiles(folder), place, stages);
            const layers = outputs.flatMap(o => (o.kind === 'location' ? (o.location.map?.layers ?? []) : []));
            /* an act with floors has a layer each, any other act one */
            const rooms = [...layers.filter(l => !l.yRange).flatMap(l => l.rooms ?? []), ...new Set(layers.filter(l => l.yRange).flatMap(l => l.rooms ?? []))];
            const expected = stages.flatMap(s => [...Array(SA_LAND_ACTS.get(s) ?? 0).keys()].map(a => s * SA_STAGE_ACTS + a));
            expect(rooms.sort((a, b) => a - b), place.name).toEqual(expected.sort((a, b) => a - b));
        }
    });

    it("SA-36, SA-37: paints every map from textures its land names, all the outline's ground and nothing past it", { timeout: BUILD_ALL_MS }, () => {
        const files = folderFiles(folder);
        /* a picture pixel's place on the drawing, which is half as wide; and the margin round the ground, 3 units, with one for the rounding */
        const [W, H, NEAR] = [1000, 950, 4];
        const bare: string[] = [];
        /* the land names its texture list, with how many it holds, and sometimes its archive's name */
        for (const [stage, archives] of ACT_TEXTURES)
            for (const [act, name] of archives.entries()) {
                const mem = stageMemory(folder, stage);
                const table = landTableOf(mem, stage, act) ?? 0;
                const [said, list] = [mem.u32(table + 20), mem.u32(table + 24)];
                expect(readPvm(decompressPrs(files.read(`SONICADV/${name}.PRS`))).length, name).toBe(mem.u32(list + 4));
                if (said && mem.holds(said)) expect(mem.text(said).toUpperCase()).toBe(name);
            }
        for (const map of drawnMaps(files)) {
            const scene = sceneOf(stageMemory(folder, map.stage), map.stage, map.act, files, new Textures(decompressPrs(files.read(map.archive))));
            /* throws for a texture the archive hasn't, so the archive is the land's */
            const picture = paintScene(scene, map.floor);
            if (!picture) continue;
            if (!worthDrawing(picture)) bare.push(map.layer);
            const { a, tx, ty } = { a: scene.affine.scale, tx: scene.affine.tx, ty: scene.affine.ty };
            const to = scene.cuts[map.floor] ?? Infinity;
            const from = scene.cuts[map.floor - 1] ?? -Infinity;
            const allowed = new Uint8Array(W * H);
            const missed: number[] = [];
            for (const [list, ground] of [[scene.ground, true], [scene.roofs, true], [scene.water, false]] as const)
                for (const t of list) {
                    /* a floor above this one: the outline's thin line, and nothing in the picture */
                    if (Math.min(...t.map(v => v.y)) > to) continue;
                    const p = t.map(v => [v.x * a + tx, v.z * a + ty] as const);
                    const [x0, x1] = [Math.min(...p.map(q => q[0])) - NEAR, Math.max(...p.map(q => q[0])) + NEAR];
                    const [y0, y1] = [Math.min(...p.map(q => q[1])) - NEAR, Math.max(...p.map(q => q[1])) + NEAR];
                    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(H - 1, y1); y++)
                        for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(W - 1, x1); x++) if (!allowed[y * W + x] && distance(p, x + 0.5, y + 0.5) <= NEAR) allowed[y * W + x] = 1;
                    if (!ground || Math.max(...t.map(v => v.y)) > to || Math.min(...t.map(v => v.y)) < from) continue;
                    const [cx, cy] = [Math.floor(((p[0]?.[0] ?? 0) + (p[1]?.[0] ?? 0) + (p[2]?.[0] ?? 0)) * (2 / 3)), Math.floor(((p[0]?.[1] ?? 0) + (p[1]?.[1] ?? 0) + (p[2]?.[1] ?? 0)) * (2 / 3))];
                    /* a sliver thinner than a pixel may have none of its own */
                    if (inradius(p) > 1 && !picture.pixels[(cy * picture.width + cx) * 4 + 3]) missed.push(cx, cy);
                }
            let past = 0;
            for (let y = 0; y < picture.height; y++) for (let x = 0; x < picture.width; x++) if (picture.pixels[(y * picture.width + x) * 4 + 3] && !allowed[(y >> 1) * W + (x >> 1)]) past++;
            expect(past, `${map.label}: pixels past the outline's ground and water`).toBe(0);
            expect(missed, `${map.label}: ground with nothing on it`).toEqual([]);
        }
        /* the maps the README says keep only their outline: were nothing read, it'd be every one */
        expect(bare).toEqual(['sky-deck.6-0', 'chaos-0.15-0', 'chaos-2.16-0', 'chaos-4.17-0', 'perfect-chaos.19-0']);
    });

    it('SA-37: paints no roof over ground a pin stands on: where it is covered, things stand on both, or it is far below; and nothing stands on ground taken for a roof', { timeout: BUILD_ALL_MS }, () => {
        const files = folderFiles(folder);
        const covered: string[] = [];
        const lost: string[] = [];
        let [pins, used] = [0, 0];
        for (const map of drawnMaps(files)) {
            const mem = stageMemory(folder, map.stage);
            const { ground, roofs, cuts } = sceneOf(mem, map.stage, map.act, files, new Textures(decompressPrs(files.read(map.archive))));
            if (map.floor > cuts.length) continue;
            const [from, to] = [cuts[map.floor - 1] ?? -Infinity, cuts[map.floor] ?? Infinity];
            const heightsIn = (tris: readonly Triangle[], x: number, z: number) => tris.flatMap(t => heightAt(t, x, z) ?? []).filter(h => h < to);
            /* what's painted: a roof only where the floor has no ground */
            const top = (x: number, z: number) => {
                const [g, r] = [Math.max(...heightsIn(ground, x, z).filter(h => h >= from)), Math.max(...heightsIn(roofs, x, z).filter(h => h >= from))];
                return g === -Infinity ? r : g;
            };
            for (const [x, y, z] of [...usedSpots(mem, map.stage, map.act, files), ...actPins(mem, map.stage, map.act, files).map(p => p.world)]) {
                const own = Math.max(...heightsIn([...ground, ...roofs], x, z).filter(h => h <= y + PIN_SINK));
                if (own < from || own === -Infinity) continue;
                used++;
                if (top(x, z) < own - PIN_SINK) lost.push(`${map.layer} ${[x, y, z].map(Math.round).join(' ')}`);
            }
            const under = actPins(mem, map.stage, map.act, files).filter(({ world: [x, y, z] }) => {
                const own = Math.max(...heightsIn([...ground, ...roofs], x, z).filter(h => h <= y + PIN_SINK));
                /* another floor's pin, or one over no ground */
                if (own < from || own === -Infinity) return false;
                pins++;
                return top(x, z) > y + HEAD && top(x, z) > own + HEADROOM;
            });
            if (under.length) covered.push(map.layer);
        }
        expect(pins).toBeGreaterThan(0);
        expect(used).toBeGreaterThan(pins);
        /* nothing a player uses or collects stands on ground that lower ground was painted for */
        expect(lost).toEqual([]);
        /* the crossings the README's Caveats speak of (Sky Deck's first act keeps its Outline): a map that joins them has a room under a roof */
        expect(covered).toEqual([
            'emerald-coast.1-0', 'emerald-coast.1-1', 'windy-valley.2-0', 'windy-valley.2-1', 'windy-valley.2-2', 'twinkle-park.3-0', 'twinkle-park.3-1-3f',
            'speed-highway.4-0', 'speed-highway.4-2', 'red-mountain.5-0', 'red-mountain.5-1', 'red-mountain.5-2', 'sky-deck.6-0',
            'sky-deck.6-2', 'lost-world.7-0', 'lost-world.7-1', 'ice-cap.8-0', 'casinopolis.9-0-4f', 'casinopolis.9-1-1f',
            'final-egg.10-1-4f', 'final-egg.10-2-1f', 'hot-shelter.12-1-3f', 'hot-shelter.12-2-1f', 'hot-shelter.12-2-3f', 'station-square.26-3',
            'egg-carrier.29-1-2f', 'mystic-ruins.33-2', 'the-past.34-0',
        ]);
    });

    it('SA-20: finds floors in every act listed as having them, parted where the ground stacks and not through it', { timeout: BUILD_ALL_MS }, () => {
        const files = folderFiles(folder);
        const CELL = 10;
        for (const [stage, acts] of SA_FLOOR_ACTS) {
            const mem = stageMemory(folder, stage);
            for (const act of acts) {
                const what = `stage ${stage} act ${act}`;
                const table = landTableOf(mem, stage, act);
                if (table === undefined) throw new Error(`${what}: no land`);
                const land = [...readLand(mem, table), ...placedGround(mem, stage, act, files)];
                const stacked = actFloors(land);
                if (!stacked) throw new Error(`${what}: one floor`);
                /* the heights 10 apart round a cut hold little of the ground, and the cuts part a good
                 * share of the spots with ground over ground (one floor's own props stay together) */
                const cuts = stacked.floors.slice(1).map(f => f.yRange[0]);
                const columns = [...stackedLevels(cellColumns(groundOf(land), CELL), HEADROOM).values()];
                const heights = columns.flat();
                for (const cut of cuts) expect(heights.filter(y => Math.abs(y - cut) < 10).length / heights.length, `${what}, the cut at ${cut}`).toBeLessThan(0.2);
                const stacks = columns.flatMap(ys => ys.slice(1).map((low, i) => [low, ys[i] ?? low] as const));
                expect(stacks.filter(([low, high]) => cuts.some(c => low < c && high >= c)).length / stacks.length, what).toBeGreaterThan(0.35);
                /* each spot on the ground is on the floor whose heights hold it; most spots in the
                 * middle of a triangle, since a slope's cells take their height at the cell's own */
                const spots = groundOf(land).map(([a, b, c]) => [(a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3] as const);
                const right = spots.filter(s => {
                    const range = stacked.floors[stacked.floorAt(s)]?.yRange;
                    return range !== undefined && s[1] >= range[0] && s[1] < range[1];
                });
                expect(right.length / spots.length, what).toBeGreaterThan(0.9);
            }
        }
    });

    it("SA-05: bridges Emerald Coast's first act: the placed ground meets the land at the bridge's start and runs on", { timeout: BUILD_ALL_MS }, () => {
        const mem = stageMemory(folder, SA_BRIDGE.stage);
        const table = landTableOf(mem, SA_BRIDGE.stage, SA_BRIDGE.act);
        if (table === undefined) throw new Error('no land');
        const spots = (land: readonly LandPiece[]): Spot[] => groundOf(land).flatMap(t => t.map(v => [v.x, v.z] as const));
        const land = spots(readLand(mem, table));
        const placed = spots(placedGround(mem, SA_BRIDGE.stage, SA_BRIDGE.act, folderFiles(folder)));
        const [x, z, length] = [mem.f32(SA_BRIDGE.x), mem.f32(SA_BRIDGE.z), mem.f32(SA_BRIDGE.length)];
        const near = (at: Spot, list: readonly Spot[], reach: number) => list.some(([px, pz]) => Math.hypot(px - at[0], pz - at[1]) <= reach);
        /* the reach of an end piece, from its own model, and as much again for a step across */
        const end = reachOf(collisionTriangles(mem, SA_BRIDGE.end));
        expect(near([x, z], land, 2 * end)).toBe(true);
        /* past the far end, a pier's section (not the bridge's own pieces) */
        expect(near([x + length, z], placed.filter(([px]) => px > x + length + end), 2 * end)).toBe(true);
    });

    it("SA-05: finds each object posed by more than its entry in a file its stage is played with, by the act's land or another", { timeout: BUILD_ALL_MS }, () => {
        /* a constant read from the wrong place would put it far from anything; belts cross a void in
         * a chain, each near the next, so another piece counts as well as the land */
        const NEAR = 250;
        const files = folderFiles(folder);
        const met = new Set<number>();
        for (const stage of new Set(SA_PLACED_PIECES.map(k => k.stage))) {
            const mem = stageMemory(folder, stage);
            const odd = new Set(SA_PLACED_PIECES.filter(k => k.stage === stage).map(k => k.step));
            for (let act = 0; act < (SA_LAND_ACTS.get(stage) ?? 0); act++) {
                const steps = objectSteps(mem, stage, act);
                const table = landTableOf(mem, stage, act);
                if (table === undefined) throw new Error(`stage ${stage} act ${act} has no land`);
                const land = groundOf(readLand(mem, table)).flat();
                const pieces: Array<{ step: number; ground: Vec3[] }> = [];
                /* what the act's code places, whatever its files do */
                const byCode = placedGround(mem, stage, act, { has: () => false, read: () => new Uint8Array(32) }).flatMap(p => p.triangles).length;
                for (const name of new Set(setFilesOf(stage, act, p => files.has(p)))) {
                    if (name === undefined) continue;
                    const data = files.read(name);
                    readSet(data).forEach((e, i) => {
                        const step = steps[e.kind] ?? 0;
                        if (!odd.has(step)) return;
                        const one = new Uint8Array(64);
                        one[0] = 1;
                        one.set(data.subarray(32 + i * 32, 64 + i * 32), 32);
                        const all = placedGround(mem, stage, act, { has: p => p === name, read: () => one }).flatMap(p => p.triangles);
                        const own = byCode ? all.slice(0, -byCode) : all;
                        /* a file the game never plays the act with */
                        if (own.length === 0) return;
                        met.add(step);
                        const what = `stage ${stage} act ${act} step 0x${step.toString(16)}`;
                        const ground = groundOf([{ flags: SA_SURFACE.solid, triangles: own }]).flat();
                        expect(ground.length, what).toBeGreaterThan(0);
                        pieces.push({ step, ground });
                    });
                }
                for (const piece of pieces) {
                    const around = [land, ...pieces.filter(p => p !== piece).map(p => p.ground)].flat();
                    const near = piece.ground.some(g => around.some(p => Math.hypot(p.x - g.x, p.y - g.y, p.z - g.z) < NEAR));
                    expect(near, `stage ${stage} act ${act} step 0x${piece.step.toString(16)}`).toBe(true);
                }
            }
        }
        expect([...met].sort()).toEqual(SA_PLACED_PIECES.map(k => k.step).sort());
    });

    it("SA-05: pairs each ground object with the task that places it: the first ground object the task's code loads", { timeout: BUILD_ALL_MS }, () => {
        const CODE = 0x1000;
        /* whose code reaches the object another way (a table, a routine they share), so this can't tell
         * their pairing: pier.c, raft.c, Lost World's wheels and footholds, and some of Sky Deck's, Hot
         * Shelter's and Perfect Chaos's */
        const ELSEWHERE = [
            0x0c903240, 0x0c9058ec, 0x0c901f50, 0x0c901f56, 0x0c901f5c, 0x0c901fc6, 0x0c901fcc, 0x0c901fd2, 0x0c902038,
            0x0c901fe4, 0x0c901ffc, 0x0c90c952, 0x0c90c9a4, 0x0c90ca20, 0x0c90ca72, 0x0c90cac4, 0x0c90cb48, 0x0c90cb9a,
            0x0c90cbec, 0x0c91c970, 0x0c91c97a, 0x0c91c984, 0x0c91c98e, 0x0c91bd9c, 0x0c91bda6, 0x0c91be00, 0x0c910a20,
            0x0c9035c0, 0x0c9001c4, 0x0c9001c8, 0x0c9001cc, 0x0c9001d0,
        ];
        /* SH-4's mov.l @(disp,PC),Rn: 0xDndd loads the word dd words past the next aligned one */
        const loaded = (mem: Memory, at: number): number | undefined => {
            const op = mem.u16(at);
            return op >> 12 === 0xd ? mem.u32((at & ~3) + 4 + (op & 0xff) * 4) & 0x1fffffff : undefined;
        };
        const odd: number[] = [];
        for (const stage of new Set(SA_GROUND_KINDS.map(k => k.stage))) {
            const mem = stageMemory(folder, stage);
            const kinds = SA_GROUND_KINDS.filter(k => k.stage === stage);
            const objects = new Set(kinds.map(k => k.object & 0x1fffffff));
            for (const { step, object } of kinds) {
                let first: number | undefined;
                for (let at = step; at < step + CODE && first === undefined; at += 2) {
                    const value = loaded(mem, at);
                    if (value !== undefined && objects.has(value)) first = value;
                }
                if (first !== (object & 0x1fffffff)) odd.push(step);
            }
        }
        expect(odd.sort()).toEqual(ELSEWHERE.sort());
    });

    it("SA-05: fills the holes in Twinkle Park's corridor with the trapdoors level with it, and widens it by none", { timeout: BUILD_ALL_MS }, () => {
        const [stage, act] = [3, 2];
        const mem = stageMemory(folder, stage);
        const table = landTableOf(mem, stage, act);
        if (table === undefined) throw new Error('no land');
        const land = groundOf(readLand(mem, table));
        const files = folderFiles(folder);
        const steps = objectSteps(mem, stage, act);
        const laid = setFilesOf(stage, act, p => files.has(p)).flatMap(f => (f === undefined ? [] : readSet(files.read(f)))).filter(e => steps[e.kind] === SA_PIT.step);
        const tiles = groundOf(placedGround(mem, stage, act, files));
        expect(tiles.length).toBeGreaterThan(0);
        expect(tiles.length / 2).toBeLessThan(laid.length / 4);
        /* ground drawn by no land: each tile's middle, with land on both sides of it along the corridor */
        const over = (x: number, z: number) => land.some(([a, b, c]) => {
            const side = (p: Vec3, q: Vec3) => (x - q.x) * (p.z - q.z) - (p.x - q.x) * (z - q.z);
            const s = [side(a, b), side(b, c), side(c, a)];
            return s.every(v => v >= 0) || s.every(v => v <= 0);
        });
        for (const t of tiles) {
            const [x, z] = [(Math.min(...t.map(v => v.x)) + Math.max(...t.map(v => v.x))) / 2, (Math.min(...t.map(v => v.z)) + Math.max(...t.map(v => v.z))) / 2];
            expect(over(x, z)).toBe(false);
            const reach = [35, 45];
            expect(reach.some(d => over(x, z - d)) && reach.some(d => over(x, z + d))).toBe(true);
        }
    });

    it("SA-05: finds each kind of ground object placed in its stage, and ground facing up at each on its own", { timeout: BUILD_ALL_MS }, () => {
        const files = folderFiles(folder);
        const met = new Set<number>();
        for (const stage of new Set(SA_GROUND_KINDS.map(k => k.stage))) {
            const kinds = new Map(SA_GROUND_KINDS.filter(k => k.stage === stage).map(k => [k.step, k]));
            const mem = stageMemory(folder, stage);
            for (let act = 0; act < (SA_LAND_ACTS.get(stage) ?? 0); act++) {
                /* the bridge, which no file places */
                const alone = (read: () => Uint8Array) => placedGround(mem, stage, act, { has: () => true, read }).flatMap(p => p.triangles);
                const bridge = alone(() => new Uint8Array(32)).length;
                const steps = objectSteps(mem, stage, act);
                for (const name of new Set(setFilesOf(stage, act, p => files.has(p)))) {
                    if (name === undefined) continue;
                    const data = files.read(name);
                    readSet(data).forEach((e, i) => {
                        const kind = kinds.get(steps[e.kind] ?? 0);
                        if (!kind) return;
                        met.add(kind.step);
                        const what = `stage ${stage} act ${act} step 0x${kind.step.toString(16)}`;
                        /* a set file of this entry only: a count of 1, then its 32 bytes */
                        const one = new Uint8Array(64);
                        one[0] = 1;
                        one.set(data.subarray(32 + i * 32, 64 + i * 32), 32);
                        const all = alone(() => one);
                        const own = bridge ? all.slice(0, -bridge) : all;
                        /* the model as the task's copy poses it: moved and turned only, whatever pose the object itself has */
                        const zero = { x: 0, y: 0, z: 0 };
                        const model = collisionTriangles(mem, kind.object, new Set(), { pos: zero, ang: zero, scl: { x: 1, y: 1, z: 1 } });
                        expect(own.length, what).toBe(model.length);
                        const ground = groundOf([{ flags: SA_SURFACE.solid, triangles: own }]);
                        expect(ground.length, what).toBeGreaterThan(0);
                        /* within its own model's reach of where the file puts it, in height too */
                        const [x, y, z] = e.pos;
                        expect(Math.max(...own.flat().map(v => Math.hypot(v.x - x, v.y - y, v.z - z))), what).toBeCloseTo(Math.max(...model.flat().map(v => Math.hypot(v.x, v.y, v.z))), 1);
                    });
                }
            }
        }
        expect([...met].sort()).toEqual(SA_GROUND_KINDS.map(k => k.step).sort());
    });

    it("SA-05: the last story's set files place no ground the characters' files don't", { timeout: BUILD_ALL_MS }, () => {
        const files = folderFiles(folder);
        const steps = new Set([...SA_GROUND_KINDS, ...SA_PLACED_PIECES].map(k => `${k.stage}:${k.step & 0x1fffffff}`));
        let read = 0;
        for (const [stage, acts] of SA_LAND_ACTS) {
            for (let act = 0; act < acts; act++) {
                const last = lastStoryFileOf(stage, act, p => files.has(p));
                if (last === undefined) continue;
                const list = objectSteps(stageMemory(folder, stage), stage, act);
                const ground = (name: string) =>
                    readSet(files.read(name))
                        .filter(e => steps.has(`${stage}:${(list[e.kind] ?? 0) & 0x1fffffff}`))
                        .map(e => JSON.stringify([e.kind, e.pos, e.ang]));
                const others = new Set(setFilesOf(stage, act, p => files.has(p)).flatMap(f => (f === undefined ? [] : ground(f))));
                const own = ground(last);
                read += own.length;
                expect(own.filter(e => !others.has(e)), `stage ${stage} act ${act}`).toEqual([]);
            }
        }
        /* Station Square's has its lifts */
        expect(read).toBeGreaterThan(0);
    });

    it("SA-32: fills the gaps in the way: ground where the land has none, in each act that had one", { timeout: BUILD_ALL_MS }, () => {
        const files = folderFiles(folder);
        const CELL = 4;
        const SAME = 4;
        /* a spot counts as a gap when the act's land has nothing at the placed ground's height */
        const acts = [[7, 0], [7, 1], [9, 0], [26, 2], [26, 3], [26, 4], [32, 1], [33, 1], [33, 2]] as const;
        for (const [stage, act] of acts) {
            const what = `stage ${stage} act ${act}`;
            const mem = stageMemory(folder, stage);
            const table = landTableOf(mem, stage, act);
            if (table === undefined) throw new Error(`${what}: no land`);
            const land = cellColumns(groundOf(readLand(mem, table)), CELL);
            const placed = cellColumns(groundOf(placedGround(mem, stage, act, files)), CELL);
            const gaps = [...placed].filter(([cell, [top = 0]]) => !(land.get(cell) ?? []).some(y => Math.abs(y - top) <= SAME));
            expect(gaps.length / placed.size, what).toBeGreaterThan(0.5);
        }
    });

    it('SA-05: takes the side the game stands things on as up: item boxes on the ground have ground at their feet, not a ceiling', { timeout: BUILD_ALL_MS }, () => {
        const files = folderFiles(folder);
        const back = (t: Triangle): Triangle => [t[0], t[2], t[1]];
        /* a box rests on its floor, give or take a step */
        const STEP = 6;
        const under = (tris: readonly Triangle[], [x, y, z]: readonly [number, number, number]) => tris.some(t => {
            const at = heightAt(t, x, z);
            return at !== undefined && Math.abs(at - y) <= STEP;
        });
        let boxes = 0, onGround = 0, onCeiling = 0;
        for (const [stage, acts] of SA_LAND_ACTS) {
            const mem = stageMemory(folder, stage);
            for (let act = 0; act < acts; act++) {
                const name = setFileName(stage, act, 'S');
                const table = landTableOf(mem, stage, act);
                if (table === undefined || name === undefined || !files.has(name)) continue;
                const steps = objectSteps(mem, stage, act);
                const entries = readSet(files.read(name)).filter(e => steps[e.kind] === SA_STEPS.itemBox);
                if (!entries.length) continue;
                const land = readLand(mem, table);
                const up = groundOf(land);
                const down = groundOf(land.map(p => ({ ...p, triangles: p.triangles.map(back) })));
                for (const e of entries) {
                    boxes++;
                    if (under(up, e.pos)) onGround++;
                    else if (under(down, e.pos)) onCeiling++;
                }
            }
        }
        /* the rest stand on objects or float off the land */
        expect(onGround).toBeGreaterThan(boxes / 2);
        expect(onCeiling).toBeLessThan(boxes / 20);
    });

    /* not a budget: room for a loaded machine to read every act's set files */
    it('SA-07: pins each field emblem, by the save bit emblem_step reads, and hides some pins by character', { timeout: BUILD_ALL_MS }, () => {
        /* each layer's calibration points share their ids (maps.ts); the pins are the rest */
        const pins = allPins(folder).filter(p => p.category !== undefined);
        expect(pins.length).toBeGreaterThan(0);
        const emblemBits = pins.filter(p => p.category === 'emblems').map(p => JSON.stringify(p.collectedBy));
        /* emblem.c: EMBLEM_STATION_SQUARE (118) to EMBLEM_MYSTIC_RUINS + 3 (129) */
        const fieldBits = [...Array(12).keys()].map(i => {
            const n = 118 + i;
            return JSON.stringify({ bit: { set: 'emblems', index: n >> 3, mask: 1 << (n & 7) } });
        });
        expect(new Set(emblemBits)).toEqual(new Set(fieldBits));
        /* every upgrade the disc places shows as itself: level_item_pick swaps none */
        const upgrades = pins.filter(p => p.category === 'upgrades' && p.label !== 'Lure');
        expect(upgrades.length).toBeGreaterThan(0);
        for (const p of upgrades) {
            const u = SA_UPGRADES.find(x => x.name === p.label);
            expect(p.collectedBy, p.id).toEqual(u && eventFlag(u.flag));
        }
        const variants = new Set<string>(SA_CHARACTERS);
        for (const pin of pins) {
            for (const v of JSON.stringify(pin.hiddenWhen ?? {}).matchAll(/"variant":"([^"]+)"/g)) expect(variants.has(v[1] ?? ''), pin.id).toBe(true);
            expect(pin.world.every(Number.isFinite), pin.id).toBe(true);
        }
        expect(new Set(pins.map(p => p.id)).size).toBe(pins.length);
        expect(pins.some(p => p.category === 'item-boxes' && p.hiddenWhen !== undefined)).toBe(true);
    });

    /* not a budget: room for a loaded machine to read the fields' set files */
    it("SA-07: shows the last story only what its own set file places, and Sonic only what his does, in each act with one", { timeout: BUILD_ALL_MS }, () => {
        const files = folderFiles(folder);
        const sonicIn = (lastStory: boolean): GameState => ({
            phase: 'in_stage',
            provenance: { source: 'ram', asOf: 0 },
            locationId: 'station-square',
            variant: 'sonic',
            position: null,
            objectives: {},
            flags: { [SA_LAST_STORY_FLAG]: lastStory },
        });
        const spot = (p: readonly number[]) => p.map(v => v.toFixed(1)).join(',');
        const shownIn = (p: MapLandmark, lastStory: boolean) => p.hiddenWhen === undefined || evaluate(p.hiddenWhen, sonicIn(lastStory)) === 'unmet';
        let acts = 0;
        let shownPins = 0;
        for (const [stage, count] of SA_LAND_ACTS) {
            for (let act = 0; act < count; act++) {
                const last = lastStoryFileOf(stage, act, p => files.has(p));
                const sonic = setFileName(stage, act, 'S');
                if (last === undefined || sonic === undefined) continue;
                acts++;
                const mem = stageMemory(folder, stage);
                const key = (p: MapLandmark) => `${p.label}|${spot(p.world)}`;
                const pins = actPins(mem, stage, act, files).filter(p => p.category !== undefined);
                for (const [lastStory, file] of [[true, last], [false, sonic]] as const) {
                    /* what the file alone pins, read as the act's only (Sonic's) file */
                    const alone = actPins(mem, stage, act, { has: p => p === sonic, read: () => files.read(file) }).filter(p => p.category !== undefined);
                    const shown = pins.filter(p => shownIn(p, lastStory));
                    shownPins += shown.length;
                    expect(new Set(shown.map(key)), file).toEqual(new Set(alone.filter(p => shownIn(p, false)).map(key)));
                }
            }
        }
        expect(acts).toBeGreaterThan(0);
        expect(shownPins).toBeGreaterThan(0);
    });

    /* not a budget: room for a loaded machine to unpack every stage's module */
    it('SA-09: finds every enemy in the table placed somewhere on the disc, each by a step its stage lists', { timeout: BUILD_ALL_MS }, () => {
        const met = enemyStages(stage => stageMemory(folder, stage), folderFiles(folder), SA_LAND_ACTS);
        expect([...met.keys()].map(e => e.name).sort()).toEqual(SA_ENEMIES.map(e => e.name).sort());
        for (const enemy of SA_ENEMIES) {
            for (const s of enemy.steps) {
                /* a module's step is met only in its own stage */
                if (s.stage !== undefined) expect(met.get(enemy), enemy.name).toContain(s.stage);
            }
        }
        /* SA-34: every enemy is under a chip for each place it's met in, and every chip has one */
        const notes = enemyNotes(met);
        expect(actorFilterEntryProblems(SA_ENEMY_FILTERS, notes)).toEqual([]);
        for (const [enemy, stages] of met) expect(notes.actors[enemyPictureId(enemy.name)]?.filters?.['stage'], enemy.name).toHaveLength(stages.length);
        const used = new Set(Object.values(notes.actors).flatMap(a => a.filters?.['stage'] ?? []));
        expect(SA_ENEMY_FILTERS[0]?.choices.map(c => c.id).filter(id => !used.has(id))).toEqual([]);
    });

    it("SA-33: each boss's step is its module's code that sets the life gauge, and the three a set file places are at their kind's level", () => {
        /* how far past a step's start its function's constants can lie */
        const FUNCTION_BYTES = 0x800;
        /* struct object_kind: level at 1, step at 12, of 20 bytes; e103_start, e104_step and
         * e105_start, the steps the kinds name, each of which hands over to the boss's own */
        const KIND = { bytes: 20, level: 1, step: 12 };
        const PLACED = new Map([[2, 0x0c901440], [5, 0x0c900ba0], [12, 0x0c9142e0]]);
        for (const [stage, { level, step }] of SA_BOSS_TASKS) {
            const mem = stageMemory(folder, stage);
            const words = Array.from({ length: FUNCTION_BYTES / 4 }, (_, i) => mem.u32((step & ~3) + i * 4));
            expect(words, `stage ${stage}`).toContain(SA_SYMBOLS.life_gauge);
            const placed = PLACED.get(stage);
            if (placed === undefined) continue;
            const levels = [0, 1, 2].flatMap(act => {
                const list = mem.u32(SA_OBJECT_LISTS + (stage * SA_STAGE_ACTS + act) * 4);
                const kinds = mem.u32(list + 4);
                return objectSteps(mem, stage, act).flatMap((s, k) => (s === placed ? [(mem.u32(kinds + k * KIND.bytes) >> (8 * KIND.level)) & 0xff] : []));
            });
            expect(new Set(levels), `stage ${stage}`).toEqual(new Set([level]));
        }
    });

    it("SA-11: lists each character's stages in the order the disc's Emblem Results page draws them", () => {
        const boot = { name: '1ST_READ.BIN', origin: SA_BOOT_ORIGIN, data: fs.readFileSync(path.join(folder, '1ST_READ.BIN')) };
        const menus = { name: ADVERTISE.file, origin: ADVERTISE.origin, data: decompressPrs(fs.readFileSync(path.join(folder, ADVERTISE.file.replace('/', '_')))) };
        const pages = emblemPageStages(memoryOf([boot, menus]));
        expect([...pages.keys()].sort()).toEqual([...WHEEL_STORIES].sort());
        for (const [story, stages] of pages) expect(emblemStages(story), story).toEqual(stages);
    });

    it("SA-12: lists each story's action stages in the order the disc's trial lists give them", () => {
        const boot = { name: '1ST_READ.BIN', origin: SA_BOOT_ORIGIN, data: fs.readFileSync(path.join(folder, '1ST_READ.BIN')) };
        const menus = { name: ADVERTISE.file, origin: ADVERTISE.origin, data: decompressPrs(fs.readFileSync(path.join(folder, ADVERTISE.file.replace('/', '_')))) };
        const lists = trialStageLists(memoryOf([boot, menus]));
        for (const [story, stages] of lists) {
            expect(stages.length, story).toBeGreaterThan(0);
            /* the story's action stages (stage.h: STAGE_BEACH 1 to STAGE_SHELTER 12, below the
             * bosses' 15): Sky Chase and Sand Hill aren't in a trial list, and a stage the story
             * never plays (Tails' Emerald Coast) would show here */
            expect(storyStages(story).filter(stage => stage < FIRST_BOSS_STAGE), story).toEqual(stages);
        }
    });

    it("SA-13: holds an A time for exactly each timed character's stages with emblems, each a whole second on the clock", () => {
        const times = readMissionTimes(stageMemory(folder, 0));
        expect([...times.keys()]).toEqual(MISSION_TIME_ROWS.map(([c]) => c));
        for (const [c, stages] of times) {
            expect([...stages.keys()].sort((a, b) => a - b), c).toEqual([...emblemStages(c)].sort((a, b) => a - b));
            for (const [stage, frames] of stages) {
                expect(frames % FRAMES_PER_SECOND, `${c} in stage ${stage}`).toBe(0);
                expect(frames, `${c} in stage ${stage}`).toBeLessThanOrEqual(CLOCK_MAX_FRAMES);
            }
        }
        expect(() => checkMissionLabels(saPack.catalogue, missionTargetLabels(times))).not.toThrow();
    });

    it("SA-14: cuts the ring from the HUD's TIME and ring label, and each head from a lives texture, the archive the game loads", () => {
        const boot = stageMemory(folder, 0);
        /* texture.c's CON_REGULAR_LATIN, the archive every language but Japanese loads */
        expect(`SONICADV/${boot.text(CON_REGULAR_LATIN)}.PRS`).toBe(SA_HUD_PVM);
        const textures = readPvm(decompressPrs(fs.readFileSync(path.join(folder, SA_HUD_PVM.replace('/', '_')))));
        /* field_label_sprite draws a part of the texture hud_sprite's HUD_LABELS draws whole */
        const ring = readSpriteCut(boot, SA_FIELD_LABEL_SPRITE, 0);
        expect(ring.texture).toBe(readSpriteCut(boot, SA_HUD_SPRITE, HUD_LABELS).texture);
        expect(ring.v1).toBeGreaterThan(0);
        /* each head's texture is the lives face named for its character (hyoji_zanki_<initial>;
         * Big's hyoji_zankib), Dr. Eggman's and Tikal's Sonic's: the heads are in CHARACTER_ order */
        const initials: Record<SaCharacter, string> = { sonic: 's', eggman: 's', tails: 't', knuckles: 'k', tikal: 's', amy: 'a', 'e-102': 'e', big: 'b' };
        SA_CHARACTERS.forEach((c, i) => expect(textures[readSpriteCut(boot, SA_HUD_SPRITE, HUD_LIVES + i).texture]?.name, c).toMatch(new RegExp(`^hyoji_zanki_?${initials[c]}$`)));
        const icons = buildIcons(boot, decompressPrs(fs.readFileSync(path.join(folder, SA_HUD_PVM.replace('/', '_')))));
        expect(icons.map(o => o.id)).toEqual([...SA_ICON_IDS]);
        expect(icons.every(isValidAssetOutput)).toBe(true);
    });

    /* not a budget: room for a loaded machine to unpack the modules the models are in */
    it("SA-28, SA-29, SA-31: draws every upgrade, the emblem, every enemy and every boss, each a picture with something in it and no two upgrades or bosses alike", { timeout: BUILD_ALL_MS }, () => {
        const files = folderFiles(folder);
        const source = { memOf: (stage: number) => stageMemory(folder, stage), bootMem: () => stageMemory(folder, -1), read: (p: string) => files.read(p) };
        const upgrades = buildUpgradePictures(source);
        const enemies = buildEnemyPictures(source);
        const bosses = buildBossPictures(source);
        expect(upgrades.map(o => o.id)).toEqual([...SA_PICTURE_ICON_IDS]);
        expect(enemies.map(o => o.id)).toEqual(SA_ENEMIES.map(e => enemyPictureId(e.name)));
        expect(bosses.map(o => o.id)).toEqual(SA_BOSSES.map(bossPictureId));
        expect([...upgrades, ...enemies, ...bosses].every(isValidAssetOutput)).toBe(true);
        const shown = [...upgrades, ...enemies, ...bosses].map(o => (o.kind === 'image' ? o.pixels.filter((v, i) => i % 4 === 3 && v > 0).length : 0));
        expect(Math.min(...shown)).toBeGreaterThan(1000);
        for (const pictures of [upgrades, bosses]) expect(new Set(pictures.map(o => (o.kind === 'image' ? Buffer.from(o.pixels).toString('base64') : ''))).size).toBe(pictures.length);
    });

    /* not a budget: room for a loaded machine to read every act's land */
    it('SA-26: pins a goal in every stage a story clears by reaching one, each with ground under it', { timeout: BUILD_ALL_MS }, () => {
        const files = folderFiles(folder);
        /* a goal hangs in the air by less than this, or stands in its floor */
        const HANGS = 150;
        const stages = new Set<number>();
        for (const [stage, acts] of SA_LAND_ACTS) {
            const mem = stageMemory(folder, stage);
            for (let act = 0; act < acts; act++) {
                const goals = actPins(mem, stage, act, files).filter(p => p.category === 'goals');
                const table = landTableOf(mem, stage, act);
                if (!goals.length || table === undefined) continue;
                stages.add(stage);
                const ground = [...readLand(mem, table), ...placedGround(mem, stage, act, files)].flatMap(p => p.triangles);
                for (const { id, label, world } of goals) {
                    const heights = ground.map(t => heightAt(t, world[0], world[2])).filter(y => y !== undefined);
                    expect(heights.some(y => Math.abs(world[1] - y) < HANGS), `${id} ${label}`).toBe(true);
                }
            }
        }
        /* every action stage: 1 to 10 and 12 */
        expect([...stages].filter(s => s <= 12).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12]);
    });

    /* not a budget: room for a loaded machine to read every act's set files */
    it("SA-25, SA-26, SA-27: pins ways out in every field, and goals, checkpoints, shard spots and every enemy Ref names", { timeout: BUILD_ALL_MS }, () => {
        const pins = allPins(folder);
        for (const { stage, step } of EXIT_STEP_LIST) {
            const files = folderFiles(folder);
            const acts = [...Array(SA_LAND_ACTS.get(stage) ?? 0).keys()].filter(act => setFilesOf(stage, act, p => files.has(p)).some(f => f !== undefined));
            expect(acts.some(act => objectSteps(stageMemory(folder, stage), stage, act).includes(step)), `${stage} 0x${step.toString(16)}`).toBe(true);
        }
        const exits = pins.filter(p => p.kind === 'exit');
        /* each field's: its first stage number, whose layer the pins are on */
        for (const stage of [26, 29, 32, 33, 34]) expect(exits.some(p => p.id.startsWith(`exit_${stage}-`)), `${stage}`).toBe(true);
        for (const category of ['goals', 'checkpoints', 'shards']) expect(pins.some(p => p.category === category), category).toBe(true);
        expect(new Set(pins.filter(p => p.kind === 'enemy').map(p => p.label))).toEqual(new Set(SA_ENEMIES.map(e => e.name)));
    });
});
