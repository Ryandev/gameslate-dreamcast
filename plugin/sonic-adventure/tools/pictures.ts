import { guard, guardNotNull, type AssetOutput } from '@mabelguide/sdk';
import { bankRun, NJB_LIST_HEAD_BYTES, readPvb } from '../../dreamcast/bank.js';
import type { Memory } from '../../dreamcast/memory.js';
import { drawnFaces, startPoint, type Drawn, type Face, type Vec3 } from '../../dreamcast/ninja.js';
import { decompressPrs } from '../../dreamcast/prs.js';
import { decodePvr, readPvm, type PvmTexture, type RgbaImage } from '../../dreamcast/pvr.js';
import { renderStill, type StillView } from '../../dreamcast/still.js';
import { bossPictureId, SA_BOSSES } from '../bosses.js';
import { enemyPictureId, SA_ENEMIES } from '../enemies.js';
import { SA_EMBLEM_ICON, upgradeIconId } from '../icons.js';
import { SA_UPGRADES } from '../pins.js';
import type { SaCharacter } from '../source.js';
import { fitIcon, ICON_PX, trimImage } from './icons.js';

/*
 * Pictures of what the game draws as models, from the player's own disc: the upgrades, the emblem,
 * the enemies and the bosses, each its model as the game holds it, seen a little from above and one side
 * (dreamcast/still.ts). Nothing of a model is committed: only where the disc
 * holds each and where a boss's pieces go, which are read there, and, for an enemy in two pieces, a
 * rough height of our own to draw one at.
 *
 * From reshaped/sonic-adventure (facts only; no code taken): src/object/level_item.c's
 * level_item_models is each upgrade's model and texture list, by level_item_kind; the Ancient
 * Light has none, and is drawn as a sprite; src/progress/emblem.c draws emblem_object; each
 * enemy's own file (src/enemy, and the stage modules' buyon.c, cart.c, police.c and snowman.c)
 * draws its object; each boss's is what its draw function draws in the modules b_*, stg02's e103.c,
 * stg05's e104.c, stg12's e105.c and src/enemy/zero.c, at the start of the motion it stands in.
 * src/system/texture.c says which file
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

/** One of the objects a thing is drawn as. */
interface PicturePart {
    readonly object: number;
    /** the motion it's drawn at the start of: none stands as modelled */
    readonly motion?: number;
    /** where it stands, read from the disc or put by eye */
    readonly at?: (mem: Memory) => Vec3;
    /** the turn about Y the game gives it, 0x10000 all the way round */
    readonly turn?: number;
    /** its own textures' file, where they aren't the whole's */
    readonly pvm?: string;
}

interface ModelPicture {
    /** the stage whose module holds the models: none for the boot file's */
    readonly stage?: number;
    readonly pvm: string;
    readonly parts: readonly PicturePart[];
    readonly view: StillView;
}

const up = (y: number) => (): Vec3 => ({ x: 0, y, z: 0 });
const pointAt = (mem: Memory, at: number): Vec3 => ({ x: mem.f32(at), y: mem.f32(at + 4), z: mem.f32(at + 8) });

/** Each enemy's models, by its name in SA_ENEMIES. */
export const ENEMY_MODELS: ReadonlyMap<string, ModelPicture> = new Map<string, ModelPicture>([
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

/* SEAT_Y, in egg_hornet_draw_whole's constants */
const HORNET_SEAT = 0x0c9009ac;
/* the Egg Walker's legs, the motion it stands in, and the first of its parts (b_egm2/parts.c): a
 * point 4 bytes in, off the legs' root, where the turret sits. What the turret carries is at
 * cannon_mount, nozzle_mount and eggman_seat, off that. */
const WALKER = { legs: 0x0c9116c0, stands: 0x0c92203c, turret: 0x0c907ae4 + 4 } as const;
const onTurret = (mount?: number) => (mem: Memory): Vec3 => {
    const seat = startPoint(mem, WALKER.legs, { mem, at: WALKER.stands }, pointAt(mem, WALKER.turret));
    if (mount === undefined) return seat;
    const off = pointAt(mem, mount);
    return { x: seat.x + off.x, y: seat.y + off.y, z: seat.z + off.z };
};
/* draw_launchers' constants: how far out and how high each launcher is */
const LAUNCHER = { z: 0x0c91554c, y: 0x0c915550 } as const;
/* E-105's launchers, all round it (e105.c) */
const LAUNCHERS = 8;
const TURN = 0x10000;

/** Each boss's models, by its id in SA_BOSSES, standing as it does when it isn't attacking; but
 * E-101 Mk. II's, whose models are in a bank of their own. */
export const BOSS_MODELS: ReadonlyMap<string, ModelPicture> = new Map<string, ModelPicture>([
    ['chaos-0', { stage: 15, pvm: 'CHAOS0', parts: [{ object: 0x0c925754, motion: 0x0c93bc8c }], view: { yaw: 30, pitch: 10 } }],
    /* the Egg Mobile and who flies it */
    [
        'egg-hornet',
        {
            stage: 20,
            pvm: 'EGM1',
            parts: [{ object: 0x0c9104e8, motion: 0x0c91b3c8 }, { object: 0x0c91420c, at: mem => ({ x: 0, y: mem.f32(HORNET_SEAT), z: 0 }), pvm: 'EGM1EGGMAN' }],
            view: { yaw: 30, pitch: 15 },
        },
    ],
    ['chaos-2', { stage: 16, pvm: 'CHAOS2', parts: [{ object: 0x0c9191a4, motion: 0x0c934274 }], view: { yaw: 30, pitch: 15 } }],
    ['chaos-4', { stage: 17, pvm: 'CHAOS4_COMMON', parts: [{ object: 0x0c914518, motion: 0x0c91d888 }], view: { yaw: 30, pitch: 15 } }],
    /* the legs, the turret, its cannon and nozzle, and who sits in it */
    [
        'egg-walker',
        {
            stage: 21,
            pvm: 'EGM2_COMMON',
            parts: [
                { object: WALKER.legs, motion: WALKER.stands },
                { object: 0x0c9130dc, at: onTurret() },
                { object: 0x0c913504, at: onTurret(0x0c907acc) },
                { object: 0x0c91392c, at: onTurret(0x0c907ad8) },
                { object: 0x0c9414e0, at: onTurret(0x0c9081e8) },
            ],
            view: { yaw: 30, pitch: 12 },
        },
    ],
    ['chaos-6', { stage: 18, pvm: 'CHAOS6', parts: [{ object: 0x0c91efd4, motion: 0x0c9b173c }], view: { yaw: 30, pitch: 15 } }],
    ['egg-viper', { stage: 22, pvm: 'EGM3MDL', parts: [{ object: 0x0c9434a0 }], view: { yaw: 30, pitch: 12 } }],
    /* the same robot as chases her through her stages (src/enemy/zero.c) */
    ['zero', { pvm: 'EGGROB', parts: [{ object: 0x8c5ce6e4, motion: 0x8c5fb890 }], view: { yaw: 45, pitch: 12 } }],
    ['e-101-beta', { stage: 24, pvm: 'E101', parts: [{ object: 0x0c9235b0, motion: 0x0c9410e8 }], view: { yaw: 30, pitch: 15 } }],
    ['e-103-delta', { stage: 2, pvm: 'WINDY_E103', parts: [{ object: 0x0c9f3d00, motion: 0x0ca11de4 }], view: { yaw: 30, pitch: 15 } }],
    ['e-104-epsilon', { stage: 5, pvm: 'MOUNTAIN_E104', parts: [{ object: 0x0cab6900, motion: 0x0cad4974 }], view: { yaw: 30, pitch: 15 } }],
    /* its head, two rings, the pillar and the launchers */
    [
        'e-105-zeta',
        {
            stage: 12,
            pvm: 'HOT_E105',
            parts: [
                { object: 0x0ca927f8, turn: -TURN / 4 },
                { object: 0x0ca94094 },
                { object: 0x0ca957a8 },
                { object: 0x0ca9d410, motion: 0x0ca9fd0c },
                ...[...Array(LAUNCHERS).keys()].map(i => ({ object: 0x0ca9dda8, at: (mem: Memory) => ({ x: 0, y: mem.f32(LAUNCHER.y), z: mem.f32(LAUNCHER.z) }), turn: (i * TURN) / LAUNCHERS })),
            ],
            view: { yaw: 30, pitch: 12 },
        },
    ],
    ['perfect-chaos', { stage: 19, pvm: 'CHAOS7_0', parts: [{ object: 0x0c9d6e34, motion: 0x0ca32634 }], view: { yaw: 30, pitch: 12 } }],
]);

/** E-101 Mk. II's models and motions, and its textures (b_e101_r/files.c), in banks the game loads
 * beside the module; its module holds where in the bank it hovers: the object's offset and the
 * motion's (hover_offsets). */
export const MK_II = {
    id: 'e-101-mk-ii',
    stage: 25,
    models: 'SONICADV/E101R.NB',
    textures: 'SONICADV/E101R.PB',
    hoverOffsets: 0x0c907a4c,
    view: { yaw: 30, pitch: 12 },
} as const;

const MARGIN_PX = 4;

/** What the pictures are made from: a stage's memory, or the boot file's, and a file by its path. */
export interface PictureSource {
    memOf(stage: number): Memory;
    bootMem(): Memory;
    read(path: string): Uint8Array;
}

type TextureOf = (index: number) => RgbaImage;

/** Textures by index, each decoded when it's first asked for. */
function decodedOnce(from: string, textures: readonly PvmTexture[]): TextureOf {
    const decoded = new Map<number, RgbaImage>();
    return index => {
        const known = decoded.get(index);
        if (known) return known;
        const texture = textures[index];
        guard(texture !== undefined, () => `${from}: no texture ${index} (it has ${textures.length})`);
        const image = decodePvr(texture);
        decoded.set(index, image);
        return image;
    };
}

const texturesOf = (source: PictureSource, pvm: string): TextureOf => decodedOnce(pvm, readPvm(decompressPrs(source.read(`SONICADV/${pvm}.PRS`))));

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

/* more textures than one file holds: a part's index in its own file, past every earlier part's */
const FILE_STRIDE = 0x1000;

function modelPicture(source: PictureSource, { stage, pvm, parts, view }: ModelPicture): RgbaImage {
    const mem = stage === undefined ? source.bootMem() : source.memOf(stage);
    const files = [...new Set(parts.map(p => p.pvm ?? pvm))];
    const textures = files.map(f => texturesOf(source, f));
    const faces = parts.flatMap((p): Face[] => {
        const drawn: Drawn = { at: p.at?.(mem), turn: p.turn, motion: p.motion === undefined ? undefined : { mem, at: p.motion } };
        const first = files.indexOf(p.pvm ?? pvm) * FILE_STRIDE;
        return drawnFaces(mem, p.object, drawn).map(f => ({ ...f, material: { ...f.material, texture: f.material.texture + first } }));
    });
    const textureOf = (index: number): RgbaImage => {
        const file = textures[Math.floor(index / FILE_STRIDE)];
        guardNotNull(file, () => `no texture file for texture ${index}`);
        return file(index % FILE_STRIDE);
    };
    return renderStill(faces, textureOf, view, SIZE);
}

/** Each enemy's picture, by the id its note names (enemies.ts), as an actor's. */
export function buildEnemyPictures(source: PictureSource): AssetOutput[] {
    return SA_ENEMIES.map(({ name }) => {
        const model = ENEMY_MODELS.get(name);
        guardNotNull(model, `no model for ${name}`);
        return imageOf(enemyPictureId(name), modelPicture(source, model), 'actor');
    });
}

function mkTwoPicture(source: PictureSource): RgbaImage {
    const module = source.memOf(MK_II.stage);
    const bank = source.read(MK_II.models);
    const model = bankRun(bank, module.u32(MK_II.hoverOffsets));
    const motion = { ...bankRun(bank, module.u32(MK_II.hoverOffsets + 4)), headBytes: NJB_LIST_HEAD_BYTES };
    return renderStill(drawnFaces(model.mem, model.at, { motion }), decodedOnce(MK_II.textures, readPvb(source.read(MK_II.textures))), MK_II.view, SIZE);
}

/** Each boss's picture, by the icon its entry names (bosses.ts). */
export function buildBossPictures(source: PictureSource): AssetOutput[] {
    return SA_BOSSES.map(boss => {
        if (boss.id === MK_II.id) return imageOf(bossPictureId(boss), mkTwoPicture(source), 'icon');
        const model = BOSS_MODELS.get(boss.id);
        guardNotNull(model, `no model for ${boss.title}`);
        return imageOf(bossPictureId(boss), modelPicture(source, model), 'icon');
    });
}
