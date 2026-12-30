import { isValidAssetOutput, type AssetOutput } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { fakeDisc } from '../../dreamcast/fixtures/fake-disc.js';
import { prsLiterals } from '../../dreamcast/fixtures/fake-ninja.js';
import { fakePvm, type FakeTexture } from '../../dreamcast/fixtures/fake-pvm.js';
import { memoryOf } from '../../dreamcast/memory.js';
import { NJD_TEXFMT } from '../../dreamcast/pvr.js';
import { fakeHudBoot, type FakeCut } from '../fixtures/fake-hud.js';
import { headIconId, SA_ICON_IDS, SA_RING_ICON } from '../icons.js';
import { SA_CHARACTERS } from '../source.js';
import { ICONS_ASSET, saExtractor } from './assets.js';
import { buildIcons, fitIcon, HUD_LIVES, ICON_PX, SA_HUD_PVM, trimImage } from './icons.js';
import { SA_BOOT_ORIGIN } from './lands.js';

const ARGB_4444 = NJD_TEXFMT.TWIDDLED | NJD_TEXFMT.ARGB_4444;
const CLEAR = 0x0000;
/* made-up colours, opaque: the label's top row and its lower part apart, so a cut that keeps the
 * wrong part shows; each head its own blue */
const TOP = 0xff00;
const LOW = 0xf0f0;
const head = (i: number) => 0xf000 | i;
const LABEL = 1;

/* an 8 px label texture: a mark in its top half (the word beside the ring) and one in its lower
 * half (the ring), which the field's cut, v 128 to 256, keeps alone */
const label: FakeTexture = { name: 'label', format: ARGB_4444, size: 8, texel: (x, y) => (y === 1 && x === 1 ? TOP : y >= 5 && y <= 6 && x >= 2 && x <= 3 ? LOW : CLEAR) };
/* the heads, each a 4 px square of its own colour, stored backwards: a character's texture is the
 * one its texture animation names, not its place */
const HEADS = SA_CHARACTERS.length;
const headTexture = (i: number) => 2 + HEADS - 1 - i;
const textures: FakeTexture[] = [
    { name: 'pad0', format: ARGB_4444, size: 2, texel: () => CLEAR },
    label,
    ...Array.from({ length: HEADS }, (_, k): FakeTexture => ({ name: `head${k}`, format: ARGB_4444, size: 4, texel: () => head(HEADS - 1 - k) })),
];
const hudCuts: FakeCut[] = [
    ...Array.from({ length: HUD_LIVES }, (): FakeCut => ({ texture: 0, uv: [0, 0, 256, 256] })),
    ...SA_CHARACTERS.map((_, i): FakeCut => ({ texture: headTexture(i), uv: [0, 0, 256, 256] })),
];
const fieldCuts: FakeCut[] = [{ texture: LABEL, uv: [0, 128, 256, 256] }];
const bootOf = (bytes: Uint8Array) => memoryOf([{ name: 'boot', origin: SA_BOOT_ORIGIN, data: bytes }]);

const pixel = (o: AssetOutput | undefined, x: number, y: number) => {
    if (o?.kind !== 'image') throw new Error('not an image');
    return [...o.pixels.subarray((y * o.width + x) * 4, (y * o.width + x) * 4 + 4)];
};
const colours = (o: AssetOutput | undefined) => {
    if (o?.kind !== 'image') throw new Error('not an image');
    const seen = new Set<string>();
    for (let i = 0; i < o.pixels.length; i += 4) if (o.pixels[i + 3]) seen.add(o.pixels.subarray(i, i + 4).join(','));
    return [...seen];
};

describe('buildIcons', () => {
    const icons = buildIcons(bootOf(fakeHudBoot(hudCuts, fieldCuts)), fakePvm(textures));
    const byId = new Map(icons.map(o => [o.id, o]));

    it('SA-14: builds the ring and every character\'s head, the ids the pack names, as icons the core takes', () => {
        expect(icons.map(o => o.id)).toEqual([...SA_ICON_IDS]);
        for (const o of icons) {
            expect(isValidAssetOutput(o)).toBe(true);
            expect(o).toMatchObject({ kind: 'image', width: ICON_PX, height: ICON_PX, purpose: 'icon' });
        }
    });

    it("SA-14: cuts the ring from the label as the field's sprite does, its border trimmed", () => {
        const ring = byId.get(SA_RING_ICON);
        /* the 2 px mark alone, scaled to 120 px and centred */
        expect(colours(ring)).toEqual(['0,255,0,255']);
        expect(pixel(ring, 4, 4)).toEqual([0, 255, 0, 255]);
        expect(pixel(ring, 123, 123)).toEqual([0, 255, 0, 255]);
        expect(pixel(ring, 3, 3)).toEqual([0, 0, 0, 0]);
    });

    it("SA-14: gives each character the head the HUD's sprite draws for them", () => {
        SA_CHARACTERS.forEach((c, i) => {
            expect(colours(byId.get(headIconId(c))), c).toEqual([`0,0,${i * 17},255`]);
        });
    });

    it("refuses a sprite whose texture list isn't con_regular's", () => {
        expect(() => buildIcons(bootOf(fakeHudBoot(hudCuts, fieldCuts, 0x8c010000)), fakePvm(textures))).toThrow(/not con_regular's/);
    });

    it('refuses a texture the archive lacks, and a cut outside its texture', () => {
        expect(() => buildIcons(bootOf(fakeHudBoot(hudCuts, [{ texture: 40, uv: [0, 0, 256, 256] }])), fakePvm(textures))).toThrow(/has no texture 40/);
        expect(() => buildIcons(bootOf(fakeHudBoot(hudCuts, [{ texture: LABEL, uv: [0, 0, 512, 256] }])), fakePvm(textures))).toThrow(/outside a 8×8 texture/);
    });
});

describe('trimImage and fitIcon', () => {
    it('refuses a picture with nothing drawn, and one bigger than the square', () => {
        expect(() => trimImage({ width: 2, height: 2, pixels: new Uint8Array(16) })).toThrow(/nothing drawn/);
        expect(() => fitIcon({ width: 200, height: 1, pixels: new Uint8Array(800) })).toThrow(/bigger than 128/);
    });
});

describe('the icons asset', () => {
    const inputs = fakeDisc({ files: { '1ST_READ.BIN': fakeHudBoot(hudCuts, fieldCuts), [SA_HUD_PVM]: prsLiterals(fakePvm(textures)) } });

    it('SA-14: is offered with the maps, and builds the icons from the disc', () => {
        expect(saExtractor().listAssets(inputs, 'folder').assets).toContainEqual({ id: ICONS_ASSET, label: "Icons: the HUD's ring and heads" });
        expect(saExtractor().buildAsset(ICONS_ASSET, inputs).map(o => o.id)).toEqual([...SA_ICON_IDS]);
    });
});
