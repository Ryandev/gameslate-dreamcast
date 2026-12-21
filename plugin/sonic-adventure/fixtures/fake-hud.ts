import { FakeRam } from '../../dreamcast/fixtures/fake-ninja.js';
import { SA_BOOT_ORIGIN } from '../tools/lands.js';
import { SA_CON_REGULAR_TEXTURES, SA_FIELD_LABEL_SPRITE, SA_HUD_SPRITE } from '../tools/icons.js';

/* A hand-made 1ST_READ.BIN holding the HUD's two sprites, for tests: made-up cuts, no game data. */

export interface FakeCut {
    readonly texture: number;
    readonly uv: readonly [number, number, number, number];
}

const TEXANIM_BYTES = 20;

/** The boot file with hud_sprite's texture animations `hud` and field_label_sprite's `field`,
 * each sprite's texture list naming `textures` (con_regular's, unless a test says otherwise). */
export function fakeHudBoot(hud: readonly FakeCut[], field: readonly FakeCut[], textures = SA_CON_REGULAR_TEXTURES): Uint8Array {
    const size = SA_CON_REGULAR_TEXTURES + 0x10 - SA_BOOT_ORIGIN;
    const boot = new FakeRam(SA_BOOT_ORIGIN, size + 0x1000);
    boot.alloc(size);
    const texlist = boot.alloc(8);
    boot.u32(texlist, textures);
    const sprite = (at: number, cuts: readonly FakeCut[]) => {
        const anims = boot.alloc(cuts.length * TEXANIM_BYTES);
        cuts.forEach((c, i) => {
            c.uv.forEach((v, k) => boot.s16(anims + i * TEXANIM_BYTES + 8 + k * 2, v));
            boot.s16(anims + i * TEXANIM_BYTES + 16, c.texture);
        });
        boot.u32(at + 24, texlist);
        boot.u32(at + 28, anims);
    };
    sprite(SA_HUD_SPRITE, hud);
    sprite(SA_FIELD_LABEL_SPRITE, field);
    return boot.data;
}
