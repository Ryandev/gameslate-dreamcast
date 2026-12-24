import { guard, guardNotNull, type AssetOutput } from '@gameslate/sdk';
import type { Memory } from '../../dreamcast/memory.js';
import { drawnFaces, type Vec3 } from '../../dreamcast/ninja.js';
import { decompressPrs } from '../../dreamcast/prs.js';
import { decodePvr, readPvm, type RgbaImage } from '../../dreamcast/pvr.js';
import { renderStill, type StillView } from '../../dreamcast/still.js';
import { enemyPictureId, SA_ENEMIES } from '../enemies.js';
import { SA_EMBLEM_ICON, upgradeIconId } from '../icons.js';
import { SA_UPGRADES } from '../pins.js';
import type { SaCharacter } from '../source.js';
import { fitIcon, ICON_PX, trimImage } from './icons.js';

/*
 * Pictures of what the game draws as models, from the player's own disc: the upgrades, the emblem
 * and the enemies, each its model as the game holds it, seen a little from above and one side
 * (dreamcast/still.ts). Nothing of a model is committed: only where the disc
 * holds each, and, for an enemy in two pieces, a rough height of our own to draw one at.
 *
 * From reshaped/sonic-adventure (facts only; no code taken): src/object/level_item.c's
 * level_item_models is each upgrade's model and texture list, by level_item_kind; the Ancient
 * Light has none, and is drawn as a sprite; src/progress/emblem.c draws emblem_object; each
 * enemy's own file (src/enemy, and the stage modules' buyon.c, cart.c, police.c and snowman.c)
 * draws its object. src/system/texture.c says which file
 * holds each texture list, whose textures are the file's, in order. Addresses from the US build's
 * config/us symbols.
 */

export const SA_LEVEL_ITEM_MODELS = 0x8c155270;
/* level_item_models: an object and a texture list, 8 bytes */
const MODEL_ROW_BYTES = 8;

/** Each character's textures, which their upgrades are drawn with: the texture list, and the file
 * texture.c fills it from. */
export const CHARACTER_TEXTURES: ReadonlyMap<SaCharacter, { texlist: number; pvm: string }> = new Map([
    ['sonic', { texlist: 0x8c1c6c94, pvm: 'SONIC' }],
    ['tails', { texlist: 0x8c257c54, pvm: 'MILES' }],
    ['knuckles', { texlist: 0x8c3537d8, pvm: 'KNUCKLES' }],
    ['amy', { texlist: 0x8c4bf3ac, pvm: 'AMY' }],
    ['e-102', { texlist: 0x8c423454, pvm: 'E102' }],
    ['big', { texlist: 0x8c525fb0, pvm: 'BIG' }],
]);

/* the stages whose modules hold the models the boot file doesn't: Station Square, the Egg
 * Carrier's inside, Mystic Ruins, the Past; Twinkle Park, Speed Highway, Ice Cap */
const STATION_SQUARE = 26;
const EGG_CARRIER_INSIDE = 32;
const MYSTIC_RUINS = 33;
const PAST = 34;
const TWINKLE_PARK = 3;
const SPEED_HIGHWAY = 4;
const ICE_CAP = 8;

interface UpgradeModel {
    /** the stage whose module holds the model: none for the boot file's */
    readonly stage?: number;
    readonly view: StillView;
}

/** Where each upgrade's model is, and the side it's recognised from; the Ancient Light has none. */
export const UPGRADE_MODELS: ReadonlyMap<string, UpgradeModel> = new Map([
    ['Crystal Ring', { stage: STATION_SQUARE, view: { yaw: 65, pitch: 15 } }],
    ['Light Speed Shoes', { stage: STATION_SQUARE, view: { yaw: 50, pitch: 25 } }],
    ['Jet Anklet', { stage: STATION_SQUARE, view: { yaw: 50, pitch: 30 } }],
    ['Rhythm Badge', { stage: PAST, view: { yaw: 70, pitch: 10 } }],
    ['Fighting Gloves', { stage: MYSTIC_RUINS, view: { yaw: 50, pitch: 20 } }],
    ['Shovel Claw', { stage: MYSTIC_RUINS, view: { yaw: 50, pitch: 20 } }],
    ['Long Hammer', { stage: EGG_CARRIER_INSIDE, view: { yaw: 45, pitch: 15, roll: 35 } }],
    ['Warrior Feather', { stage: MYSTIC_RUINS, view: { yaw: -25, pitch: 10 } }],
    ['Laser Blaster', { stage: EGG_CARRIER_INSIDE, view: { yaw: 35, pitch: 15 } }],
    ['Jet Booster', { stage: EGG_CARRIER_INSIDE, view: { yaw: 50, pitch: 40 } }],
    ['Power Rod', { view: { yaw: 40, pitch: 20, roll: -20 } }],
    ['Life Belt', { stage: MYSTIC_RUINS, view: { yaw: 65, pitch: 35 } }],
]);

const EMBLEM_OBJECT = 0x8c1c53a8;
const EMBLEM_PVM = 'EMBLEM';
/** ANCIENT_LIGHT.PRS: the light's glow first, then its later frames and its sparks. */
const ANCIENT_LIGHT = 'Ancient Light';
const ANCIENT_LIGHT_PVM = 'ANCIENT_LIGHT';

interface EnemyPicture {
    /** the stage whose module holds the models: none for the boot file's */
    readonly stage?: number;
    readonly pvm: string;
    /** its objects, a second one put about where the game stands it */
    readonly parts: ReadonlyArray<{ readonly object: number; readonly at?: Vec3 }>;
    readonly view: StillView;
}

const up = (y: number): Vec3 => ({ x: 0, y, z: 0 });

/** Each enemy's models, by its name in SA_ENEMIES. */
export const ENEMY_MODELS: ReadonlyMap<string, EnemyPicture> = new Map<string, EnemyPicture>([
    ['Kiki', { pvm: 'E_SARU', parts: [{ object: 0x8c5bb0a0 }], view: { yaw: 60, pitch: 10 } }],
    /* sai_drive_action's object */
    ['Rhinotank', { pvm: 'E_SAI', parts: [{ object: 0x8c59c12c }], view: { yaw: -60, pitch: 15 } }],
    ['Sweep', { pvm: 'E_AMENBO', parts: [{ object: 0x8c5a2e6c }], view: { yaw: -30, pitch: 25 } }],
    /* its head is a model of its own (leon_jaw_action), put by eye where it meets the body */
    ['Leon', { pvm: 'E_LEON', parts: [{ object: 0x8c5adcfc }, { object: 0x8c5af0a4, at: up(-0.5) }], view: { yaw: -35, pitch: 15 } }],
    ['Boa-Boa', { pvm: 'E_SNAKE', parts: [{ object: 0x8c59debc }], view: { yaw: 50, pitch: 15 } }],
    ['Spinner', { pvm: 'SUPI_SUPI', parts: [{ object: 0x8c5c68bc }], view: { yaw: 25, pitch: 20 } }],
    ['Electro Spinner', { pvm: 'SUPI_SUPI', parts: [{ object: 0x8c5c68bc }], view: { yaw: 25, pitch: 20 } }],
    ['Unidus', { pvm: 'UNI_A_UNIBODY', parts: [{ object: 0x8c5c3700 }], view: { yaw: 65, pitch: 15 } }],
    ['Buyon', { stage: TWINKLE_PARK, pvm: 'E_BUYON', parts: [{ object: 0x0c9c6264 }, { object: 0x0c9c47c8, at: up(5) }], view: { yaw: 30, pitch: 15 } }],
    /* the kart and who sits in it */
    ['Kart Kiki', { stage: TWINKLE_PARK, pvm: 'OBJ_SHAREOBJ', parts: [{ object: 0x0c9eab28 }, { object: 0x0c9e6874 }], view: { yaw: 25, pitch: 25 } }],
    ['Cop Speeder', { stage: SPEED_HIGHWAY, pvm: 'NISEPAT', parts: [{ object: 0x0ca7bfbc }, { object: 0x0ca79f0c }], view: { yaw: 55, pitch: 20 } }],
    ['Ice Ball', { stage: ICE_CAP, pvm: 'E_SNOWMAN', parts: [{ object: 0x0cac08ec }, { object: 0x0cabef20, at: up(9) }], view: { yaw: 20, pitch: 10 } }],
]);

const MARGIN_PX = 4;

/** What the pictures are made from: a stage's memory, or the boot file's, and a file by its path. */
export interface PictureSource {
    memOf(stage: number): Memory;
    bootMem(): Memory;
    read(path: string): Uint8Array;
}

/** A PVM's textures by index, each decoded when it's first asked for. */
function texturesOf(source: PictureSource, pvm: string): (index: number) => RgbaImage {
    const textures = readPvm(decompressPrs(source.read(`SONICADV/${pvm}.PRS`)));
    const decoded = new Map<number, RgbaImage>();
    return index => {
        const known = decoded.get(index);
        if (known) return known;
        const texture = textures[index];
        guard(texture !== undefined, () => `${pvm}: no texture ${index} (it has ${textures.length})`);
        const image = decodePvr(texture);
        decoded.set(index, image);
        return image;
    };
}

/** A light as the game adds it to what's behind it: the darker a texel, the clearer. */
export function glowOf(image: RgbaImage): RgbaImage {
    const pixels = new Uint8Array(image.pixels.length);
    for (let i = 0; i < pixels.length; i += 4) {
        const [r = 0, g = 0, b = 0] = image.pixels.subarray(i, i + 3);
        const bright = Math.max(r, g, b);
        if (bright === 0) continue;
        const alpha = Math.round((bright * (image.pixels[i + 3] ?? 0)) / 255);
        pixels.set([...[r, g, b].map(v => Math.round((v / bright) * 255)), alpha], i);
    }
    return { width: image.width, height: image.height, pixels };
}

const imageOf = (id: string, image: RgbaImage, purpose: 'icon' | 'actor'): AssetOutput => ({
    kind: 'image',
    id,
    width: image.width,
    height: image.height,
    pixels: image.pixels,
    purpose,
    encoding: { format: 'webp', lossless: true },
});

const SIZE = { side: ICON_PX, margin: MARGIN_PX };

/** Each upgrade's picture and the emblem's, as the core's icons/<id>.webp. */
export function buildUpgradePictures(source: PictureSource): AssetOutput[] {
    const boot = source.bootMem();
    const textures = new Map([...CHARACTER_TEXTURES].map(([c, { pvm }]) => [c, texturesOf(source, pvm)]));
    const upgrades = SA_UPGRADES.map((u, kind): AssetOutput => {
        const row = SA_LEVEL_ITEM_MODELS + kind * MODEL_ROW_BYTES;
        const [object, texlist] = [boot.u32(row), boot.u32(row + 4)];
        const id = upgradeIconId(u.name);
        if (u.name === ANCIENT_LIGHT) {
            guard(object === 0, () => `${u.name} has a model at 0x${object.toString(16)}, which the game draws as a sprite`);
            return imageOf(id, fitIcon(trimImage(glowOf(texturesOf(source, ANCIENT_LIGHT_PVM)(0)))), 'icon');
        }
        const model = UPGRADE_MODELS.get(u.name);
        const list = CHARACTER_TEXTURES.get(u.character);
        const textureOf = textures.get(u.character);
        guard(model !== undefined && textureOf !== undefined, () => `no model for ${u.name}`);
        guard(list?.texlist === texlist, () => `${u.name} is drawn with the textures at 0x${texlist.toString(16)}, not ${u.character}'s`);
        const mem = model.stage === undefined ? boot : source.memOf(model.stage);
        return imageOf(id, renderStill(drawnFaces(mem, object), textureOf, model.view, SIZE), 'icon');
    });
    const emblem = renderStill(drawnFaces(boot, EMBLEM_OBJECT), texturesOf(source, EMBLEM_PVM), { yaw: 15, pitch: 5 }, SIZE);
    return [...upgrades, imageOf(SA_EMBLEM_ICON, emblem, 'icon')];
}

/** Each enemy's picture, by the id its note names (enemies.ts), as an actor's. */
export function buildEnemyPictures(source: PictureSource): AssetOutput[] {
    return SA_ENEMIES.map(({ name }) => {
        const model = ENEMY_MODELS.get(name);
        guardNotNull(model, `no model for ${name}`);
        const { stage, pvm, parts, view } = model;
        const mem = stage === undefined ? source.bootMem() : source.memOf(stage);
        const faces = parts.flatMap(p => drawnFaces(mem, p.object, p.at));
        return imageOf(enemyPictureId(name), renderStill(faces, texturesOf(source, pvm), view, SIZE), 'actor');
    });
}
