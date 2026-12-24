import { describe, expect, it } from 'vitest';
import { FakeRam, prsLiterals } from '../../dreamcast/fixtures/fake-ninja.js';
import { fakePvm } from '../../dreamcast/fixtures/fake-pvm.js';
import { memoryOf } from '../../dreamcast/memory.js';
import { NJD_FLAG } from '../../dreamcast/ninja.js';
import { NJD_TEXFMT } from '../../dreamcast/pvr.js';
import { SA_BOSSES } from '../bosses.js';
import { SA_ENEMIES } from '../enemies.js';
import { saPack } from '../pack.js';
import { SA_PICTURE_ICON_IDS } from '../icons.js';
import { SA_UPGRADES } from '../pins.js';
import { BOSS_MODELS, buildBossPictures, buildEnemyPictures, buildUpgradePictures, CHARACTER_TEXTURES, ENEMY_MODELS, glowOf, MK_II, SA_LEVEL_ITEM_MODELS, UPGRADE_MODELS, type PictureSource } from './pictures.js';

/* hand-made models and textures: no game data */
const EMBLEM_OBJECT = 0x8c1c53a8;
const MODULE = 0x0c900000;
const LOOK = { flags: NJD_FLAG.texture | NJD_FLAG.ignoreLight | NJD_FLAG.doubleSide, argb: 0xffffffff, texture: 1 };
/* each archive's second texture a colour of its own: the first is never the one named */
const GREENS = [...CHARACTER_TEXTURES.values()].map(t => t.pvm);

function source(change: { texlist?: number; ancientModel?: number } = {}): PictureSource & { stages: number[] } {
    const ram = new FakeRam(SA_LEVEL_ITEM_MODELS, 0x100000);
    const table = ram.alloc(SA_UPGRADES.length * 8);
    const inBoot = ram.object({ model: ram.square(LOOK) });
    const module = new FakeRam(MODULE);
    const inModule = module.object({ model: module.square(LOOK) });
    SA_UPGRADES.forEach((u, i) => {
        const model = UPGRADE_MODELS.get(u.name);
        const object = !model ? (change.ancientModel ?? 0) : model.stage === undefined ? inBoot : inModule;
        ram.u32(table + i * 8, object);
        ram.u32(table + i * 8 + 4, model ? (change.texlist ?? CHARACTER_TEXTURES.get(u.character)?.texlist ?? 0) : 0);
    });
    ram.skipTo(EMBLEM_OBJECT);
    ram.object({ child: inBoot });
    const boot = { name: 'boot', origin: SA_LEVEL_ITEM_MODELS, data: ram.data };
    const stages: number[] = [];
    return {
        stages,
        bootMem: () => memoryOf([boot]),
        memOf: stage => {
            stages.push(stage);
            return memoryOf([boot, { name: 'module', origin: MODULE, data: module.data }]);
        },
        read: path => {
            const green = GREENS.indexOf(path.replace('SONICADV/', '').replace('.PRS', '')) + 1;
            const texture = (name: string, texel: number) => ({ name, format: NJD_TEXFMT.TWIDDLED | NJD_TEXFMT.RGB_565, size: 4, texel: () => texel });
            return prsLiterals(fakePvm([texture('first', 0xf800), texture('second', (green * 8) << 5)]));
        },
    };
}

/* not a budget: room for a loaded machine to draw every upgrade */
const DRAW_ALL_MS = 60_000;

describe('buildUpgradePictures', () => {
    it("SA-28: draws each upgrade from its model with its character's textures, the emblem, and the Ancient Light's glow", { timeout: DRAW_ALL_MS }, () => {
        const from = source();
        const images = buildUpgradePictures(from).flatMap(o => (o.kind === 'image' ? [o] : []));
        expect(images.map(i => i.id)).toEqual(SA_PICTURE_ICON_IDS);
        expect(images.every(i => i.purpose === 'icon' && i.width === 128 && i.height === 128)).toBe(true);
        const middle = (id: string) => {
            const image = images.find(i => i.id === id);
            return [...(image?.pixels.subarray((64 * 128 + 64) * 4, (64 * 128 + 64) * 4 + 4) ?? [])];
        };
        for (const u of SA_UPGRADES) {
            const [r, g, , a] = middle(`upgrade-${u.name.toLowerCase().replaceAll(' ', '-')}`);
            if (u.name === 'Ancient Light') expect([r, a]).toEqual([255, 255]);
            else expect([r, (g ?? 0) >> 2, a]).toEqual([0, (GREENS.indexOf(CHARACTER_TEXTURES.get(u.character)?.pvm ?? '') + 1) * 8, 255]);
        }
        expect(new Set(from.stages)).toEqual(new Set([...UPGRADE_MODELS.values()].flatMap(m => (m.stage === undefined ? [] : [m.stage]))));
    });

    it("SA-28: refuses a table that isn't the one it knows", () => {
        expect(() => buildUpgradePictures(source({ texlist: 0x8c000004 }))).toThrow(/Crystal Ring is drawn with the textures at 0x8c000004, not sonic's/);
        expect(() => buildUpgradePictures(source({ ancientModel: 0x8c000004 }))).toThrow(/Ancient Light has a model/);
    });

    it('SA-28: every upgrade and the Emblems count name a picture the build makes, and their pins on the Map the same', () => {
        const { items, counters, pinRules } = saPack.catalogue;
        const icons = [...items.filter(i => i.category === 'upgrades'), ...counters.filter(c => c.id === 'emblems')].map(i => i.icon);
        expect(icons).toEqual(SA_PICTURE_ICON_IDS);
        expect(new Set(pinRules.map(r => r.icon))).toEqual(new Set(SA_PICTURE_ICON_IDS));
        expect(pinRules.map(r => r.match.label)).toEqual(['Emblem', ...SA_UPGRADES.map(u => u.name)]);
    });
});

describe('buildEnemyPictures', () => {
    it('SA-29: has a model for every enemy Ref lists, and no other', () => {
        expect([...ENEMY_MODELS.keys()].sort()).toEqual(SA_ENEMIES.map(e => e.name).sort());
    });

    it('SA-29: says which model is missing rather than leave a picture out', () => {
        expect(() => buildEnemyPictures(source())).toThrow();
    });
});

describe('buildBossPictures', () => {
    it('SA-31: has a model for every boss Ref lists, and no other', () => {
        expect([...BOSS_MODELS.keys(), MK_II.id].sort()).toEqual(SA_BOSSES.map(b => b.id).sort());
    });

    it("SA-31: draws each from the module of the stage it's fought in, but ZERO, who the boot file has", () => {
        for (const { id, stage } of SA_BOSSES) expect(id === MK_II.id ? MK_II.stage : BOSS_MODELS.get(id)?.stage, id).toBe(id === 'zero' ? undefined : stage);
    });

    it('SA-31: says which model is missing rather than leave a picture out', () => {
        expect(() => buildBossPictures(source())).toThrow();
    });
});

describe('glowOf', () => {
    it('clears a light as it darkens, its colour kept', () => {
        const image = { width: 3, height: 1, pixels: Uint8Array.from([0, 0, 0, 255, 0, 64, 128, 255, 255, 255, 255, 128]) };
        expect([...glowOf(image).pixels]).toEqual([0, 0, 0, 0, 0, 128, 255, 128, 255, 255, 255, 128]);
    });
});
