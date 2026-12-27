import type { Memory } from '../../../dreamcast/memory.js';
import { apply, IDENTITY, multiply, rotateY, rotateZ, type Vec3 } from '../../../dreamcast/ninja.js';
import { SA_STAGE_ACTS } from '../../rooms.js';
import type { SetFiles } from '../pins.js';

/*
 * The light an act's land is drawn in (the decomp's src/draw/model.src, light.h and save/card.c; facts only). The game
 * takes a point's colour from the act's palette, by how its normal lies to the act's light, never from the material:
 * some lands carry a modeller's magenta and green that never show. An entry is a colour the texture is multiplied by,
 * then one added. The palettes are PL_<stage><act>B.BIN's, the light's turn SL_<stage><act>B.BIN's.
 */
export const LIGHT_STEPS = 256;

export interface Light {
    /** which way the light goes, a unit long */
    readonly direction: Vec3;
    /** red, green, blue, then what's added of each: six bytes an entry; entry 0 is a point that faces the light */
    readonly colours: Uint8Array;
    /** the same, with the next palette's added colours: a model whose first material shines */
    readonly shiny: Uint8Array;
}

/* no channel under this share of the brightest: a place in one pure light (the Past in flames) would be one flat colour */
const LEAST = 0.4;
const PALETTE_BYTES = LIGHT_STEPS * 8;
/* the light's two turns, past the act's thirty light sources */
const TURN_AT = 0x5a0;
/* ADV02.PRS's light_turns, by act and time of day (config/us/adv02/symbols.txt) */
const MYSTIC_RUINS_TURNS = 0x0ca9a098;
const MYSTIC_RUINS = 33;

/** The act whose light files a place reads where they aren't its own: by day, and on the Egg Carrier before it sinks. */
function lightAct(stage: number, act: number): [number, number] {
    /* Sonic's training room: inside the Egg Carrier (stg00/practice.c) */
    if (stage === 0) return [32, 2];
    /* Egg Walker: Station Square (b_egm2/eggmobile2.c) */
    if (stage === 21) return [26, 3];
    /* Station Square, every area by day (adv00/station_square.c) */
    if (stage >= 26 && stage <= 28) return [26, 4];
    /* the Egg Carrier's decks (adv0100/egg_carrier.c) */
    if (stage === 29 && act < 3) return [29, 0];
    /* Mystic Ruins outside, by day (adv02/mystic_ruins.c) */
    if (stage === MYSTIC_RUINS && act < 3) return [MYSTIC_RUINS, 0];
    return [stage, act];
}

/** The game's own name for it: a digit or letter a stage, and a 1 before the letter past Z. */
function lightFile(kind: 'PL' | 'SL', stage: number, act: number): string {
    const letter = stage < 10 ? String(stage) : String.fromCharCode(65 + ((stage - 10) % 26));
    return `SONICADV/${kind}${stage > 35 ? '1' : '_'}${letter}${act}B.BIN`;
}

/** The act's file, or its stage's first act's where it has none, as the game reads it. */
function read(files: SetFiles, kind: 'PL' | 'SL', stage: number, act: number): Uint8Array | undefined {
    const name = [lightFile(kind, stage, act), lightFile(kind, stage, 0)].find(n => files.has(n));
    return name === undefined ? undefined : files.read(name);
}

function coloursOf(file: Uint8Array | undefined, added: number): Uint8Array {
    const out = new Uint8Array(LIGHT_STEPS * 6);
    /* the game's own start, before it reads a file: white, with nothing added */
    for (let i = 0; i < LIGHT_STEPS; i++) out.fill(255, i * 6, i * 6 + 3);
    if (!file) return out;
    if (file.length < (added + 1) * PALETTE_BYTES) throw new Error(`a light file of ${file.length} bytes holds no palette ${added}`);
    for (let i = 0; i < LIGHT_STEPS; i++) {
        const most = Math.max(file[i * 8] ?? 0, file[i * 8 + 1] ?? 0, file[i * 8 + 2] ?? 0);
        for (let c = 0; c < 3; c++) {
            /* a colour is stored blue, green, red, alpha */
            out[i * 6 + c] = Math.max(most * LEAST, file[i * 8 + 2 - c] ?? 0);
            out[i * 6 + 3 + c] = file[added * PALETTE_BYTES + i * 8 + 6 - c] ?? 0;
        }
    }
    return out;
}

export function actLight(mem: Memory, files: SetFiles, stage: number, act: number): Light {
    const [from, at] = lightAct(stage, act);
    if (at >= SA_STAGE_ACTS) throw new Error(`stage ${from} has no act ${at}`);
    const palettes = read(files, 'PL', from, at);
    const sources = read(files, 'SL', from, at);
    let [y, z] = [0, 0];
    if (stage === MYSTIC_RUINS && act < 3) {
        const turns = MYSTIC_RUINS_TURNS + act * 24;
        [y, z] = [mem.s32(turns), mem.s32(turns + 4)];
    } else if (sources) {
        const view = new DataView(sources.buffer, sources.byteOffset, sources.byteLength);
        [y, z] = [view.getInt32(TURN_AT, true), view.getInt32(TURN_AT + 4, true)];
    }
    return {
        direction: apply([rotateY(y), rotateZ(z)].reduce(multiply, IDENTITY), { x: 0, y: -1, z: 0 }),
        colours: coloursOf(palettes, 0),
        shiny: coloursOf(palettes, 1),
    };
}

/** The entry a normal takes: 0 where it faces the light, the last where it faces away. */
export const lightStep = ({ x, y, z }: Vec3, { direction: d }: Light): number => Math.max(0, Math.min(LIGHT_STEPS - 1, (x * d.x + y * d.y + z * d.z + 1) * ((LIGHT_STEPS - 1) / 2)));
