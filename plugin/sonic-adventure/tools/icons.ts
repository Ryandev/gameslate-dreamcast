import { guard, type AssetOutput } from '@mabelguide/sdk';
import type { Memory } from '../../dreamcast/memory.js';
import { decodePvr, readPvm, type PvmTexture, type RgbaImage } from '../../dreamcast/pvr.js';
import { headIconId, SA_RING_ICON } from '../icons.js';
import { SA_CHARACTERS } from '../source.js';

/*
 * The HUD's pictures, from the player's own disc: each one the sprite the HUD draws, cut from
 * its texture as the sprite's texture animation says, its empty border trimmed, and set on a
 * 128 px square at a whole-pixel scale. Nothing here is committed (data-licensing.md).
 *
 * From reshaped/sonic-adventure (facts only; no code taken): src/hud/hud.c's draw_rings_lives
 * draws the lives' head as hud_sprite's texture animation HUD_LIVES + the character (in
 * CHARACTER_ order, player.h), and src/hud/hud.c's field_label_sprite is "the rings' label alone"
 * (the ring a field draws in place of the TIME and ring labels). Both sprites name textures of
 * con_regular_textures (hud.h), which texture.c loads from CON_REGULAR_E in every language but
 * Japanese: the texture id is the PVM entry's index. Addresses from the US build's
 * config/us/1st_read/symbols.txt; the types from the Ninja headers (NJS_SPRITE, NJS_TEXANIM,
 * NJS_TEXLIST).
 */

export const SA_HUD_PVM = 'SONICADV/CON_REGULAR_E.PRS';
export const SA_HUD_SPRITE = 0x8c1bf4e0;
export const SA_FIELD_LABEL_SPRITE = 0x8c1bf5b4;
export const SA_CON_REGULAR_TEXTURES = 0x8c1c3070;
/** hud.c: the first of the heads in hud_sprite's texture animations */
export const HUD_LIVES = 12;

/* NJS_SPRITE: p (12 bytes), sx, sy, ang, then the texture list and the animations */
const SPRITE_TLIST = 24;
const SPRITE_TANIM = 28;
/* NJS_TEXANIM (20 bytes): sx, sy, cx, cy, u1, v1, u2, v2, texid, attr, each a Sint16 */
const TEXANIM_BYTES = 20;
const TEXANIM_UV = 8;
const TEXANIM_TEXID = 16;
/* a texture animation's u and v: 256 spans the texture */
const UV_SPAN = 256;

export const ICON_PX = 128;
/* the room the picture may take, a margin left round it */
const FIT_PX = 120;

/** The part of a texture one texture animation draws. */
export interface SpriteCut {
    readonly texture: number;
    readonly u1: number;
    readonly v1: number;
    readonly u2: number;
    readonly v2: number;
}

/** A sprite's texture animation `n`, whose texture list must be con_regular's textures, so its
 * texture id is the PVM entry's index. */
export function readSpriteCut(boot: Memory, sprite: number, n: number): SpriteCut {
    const textures = boot.u32(boot.u32(sprite + SPRITE_TLIST));
    guard(textures === SA_CON_REGULAR_TEXTURES, () => `the sprite at 0x${sprite.toString(16)} names textures at 0x${textures.toString(16)}, not con_regular's`);
    const anim = boot.u32(sprite + SPRITE_TANIM) + n * TEXANIM_BYTES;
    const uv = (k: number) => boot.s16(anim + TEXANIM_UV + k * 2);
    return { texture: boot.s16(anim + TEXANIM_TEXID), u1: uv(0), v1: uv(1), u2: uv(2), v2: uv(3) };
}

/** The part of the image a cut's u and v span. */
export function cutImage(image: RgbaImage, cut: SpriteCut): RgbaImage {
    const x0 = Math.round((cut.u1 * image.width) / UV_SPAN);
    const y0 = Math.round((cut.v1 * image.height) / UV_SPAN);
    const x1 = Math.round((cut.u2 * image.width) / UV_SPAN);
    const y1 = Math.round((cut.v2 * image.height) / UV_SPAN);
    guard(0 <= x0 && x0 < x1 && x1 <= image.width && 0 <= y0 && y0 < y1 && y1 <= image.height, () => `a cut (${x0}, ${y0})-(${x1}, ${y1}) outside a ${image.width}×${image.height} texture`);
    return crop(image, { x: x0, y: y0, width: x1 - x0, height: y1 - y0 });
}

function crop(image: RgbaImage, r: { x: number; y: number; width: number; height: number }): RgbaImage {
    const pixels = new Uint8Array(r.width * r.height * 4);
    for (let y = 0; y < r.height; y++) {
        const from = ((r.y + y) * image.width + r.x) * 4;
        pixels.set(image.pixels.subarray(from, from + r.width * 4), y * r.width * 4);
    }
    return { width: r.width, height: r.height, pixels };
}

/** The image without its fully transparent border. Throws on an image with nothing drawn. */
export function trimImage(image: RgbaImage): RgbaImage {
    let [left, top, right, bottom] = [image.width, image.height, -1, -1];
    for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++) {
            if ((image.pixels[(y * image.width + x) * 4 + 3] ?? 0) === 0) continue;
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
        }
    }
    guard(right >= 0, 'a picture with nothing drawn');
    return crop(image, { x: left, y: top, width: right - left + 1, height: bottom - top + 1 });
}

/** An image on the icon square: scaled up by the largest whole factor that fits, centred. */
export function fitIcon(image: RgbaImage): RgbaImage {
    guard(image.width <= ICON_PX && image.height <= ICON_PX, () => `a ${image.width}×${image.height} icon is bigger than ${ICON_PX} px`);
    const scale = Math.max(1, Math.floor(FIT_PX / Math.max(image.width, image.height)));
    const w = image.width * scale;
    const h = image.height * scale;
    const left = Math.floor((ICON_PX - w) / 2);
    const top = Math.floor((ICON_PX - h) / 2);
    const pixels = new Uint8Array(ICON_PX * ICON_PX * 4);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const from = (Math.floor(y / scale) * image.width + Math.floor(x / scale)) * 4;
            pixels.set(image.pixels.subarray(from, from + 4), ((top + y) * ICON_PX + left + x) * 4);
        }
    }
    return { width: ICON_PX, height: ICON_PX, pixels };
}

function iconOf(id: string, textures: readonly PvmTexture[], cut: SpriteCut): AssetOutput {
    const texture = textures[cut.texture];
    guard(texture !== undefined, () => `${id}: ${SA_HUD_PVM} has no texture ${cut.texture} (it has ${textures.length})`);
    const icon = fitIcon(trimImage(cutImage(decodePvr(texture), cut)));
    return { kind: 'image', id, width: icon.width, height: icon.height, pixels: icon.pixels, purpose: 'icon', encoding: { format: 'webp', lossless: true } };
}

/** The ring and each character's head, as the core's icons/<id>.webp. */
export function buildIcons(boot: Memory, pvm: Uint8Array): AssetOutput[] {
    const textures = readPvm(pvm);
    return [
        iconOf(SA_RING_ICON, textures, readSpriteCut(boot, SA_FIELD_LABEL_SPRITE, 0)),
        ...SA_CHARACTERS.map((c, i) => iconOf(headIconId(c), textures, readSpriteCut(boot, SA_HUD_SPRITE, HUD_LIVES + i))),
    ];
}
