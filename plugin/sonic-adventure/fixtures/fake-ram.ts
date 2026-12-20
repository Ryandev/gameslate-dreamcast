import { Bytes } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { SA_HUD as H, SA_SAVE, SA_SYMBOLS as S, SA_TASK_WORK as W } from '../addresses.js';
import { SA_US_BUILD } from '../source.js';

/* Hand-made RAM for tests: the globals the pack reads, set as a test says, no game data. */

const RAM_START = 0x8c000000;
const RAM_BYTES = 16 * 1024 * 1024;

export interface FakeSaRam {
    gameMode?: number;
    demoPlaying?: number;
    stage?: number;
    act?: number;
    character?: number;
    hudHidden?: number;
    lives?: number;
    minutes?: number;
    seconds?: number;
    frames?: number;
    rings?: number;
    playTime?: number;
    score?: number;
    menuTrial?: number;
    /** player_work[0] as the game holds it; a task is placed at PLAYER_TASK unless it says 0 or
     * another pointer */
    playerPointer?: number;
    x?: number;
    y?: number;
    z?: number;
    /** ang.y, the whole Sint32 */
    yaw?: number;
    /** save_slot, the int */
    saveSlot?: number;
    /** each save's emblem bytes, from its first */
    saveEmblems?: ReadonlyArray<readonly number[]>;
    /** event_flags' bytes, by flag */
    events?: Readonly<Record<number, number>>;
}

/* where the fake player's task_work sits (a spot the pack reads nothing else from) */
export const PLAYER_TASK = 0x8c500000;

/** Main RAM from 0x8C000000 holding `values`, little-endian. */
export function fakeSaRam(values: FakeSaRam = {}): Uint8Array {
    const ram = new Uint8Array(RAM_BYTES);
    const view = new DataView(ram.buffer);
    const at = (address: number) => address - RAM_START;
    view.setInt32(at(S.game_mode), values.gameMode ?? 4, true);
    view.setUint32(at(S.demo_playing), values.demoPlaying ?? 0, true);
    view.setInt16(at(S.stage_current), values.stage ?? 1, true);
    view.setInt16(at(S.act_current), values.act ?? 0, true);
    view.setUint16(at(S.character_current), values.character ?? 0, true);
    view.setInt8(at(S.hud + H.hud_hidden), values.hudHidden ?? 0);
    view.setInt8(at(S.hud + H.lives), values.lives ?? 4);
    view.setInt8(at(S.hud + H.time_minutes), values.minutes ?? 0);
    view.setInt8(at(S.hud + H.time_seconds), values.seconds ?? 0);
    view.setInt8(at(S.hud + H.time_frames), values.frames ?? 0);
    view.setInt16(at(S.hud + H.rings), values.rings ?? 0, true);
    view.setInt32(at(S.hud + H.play_time), values.playTime ?? 1000, true);
    view.setInt32(at(S.hud + H.score), values.score ?? 0, true);
    view.setUint8(at(S.menu_trial), values.menuTrial ?? 0);
    view.setUint32(at(S.player_work), values.playerPointer ?? PLAYER_TASK, true);
    view.setInt32(at(PLAYER_TASK + W.ang_y), values.yaw ?? 0, true);
    view.setFloat32(at(PLAYER_TASK + W.pos), values.x ?? 0, true);
    view.setFloat32(at(PLAYER_TASK + W.pos + 4), values.y ?? 0, true);
    view.setFloat32(at(PLAYER_TASK + W.pos + 8), values.z ?? 0, true);
    view.setInt32(at(S.save_slot), values.saveSlot ?? 0, true);
    (values.saveEmblems ?? []).forEach((bytes, slot) =>
        bytes.forEach((b, i) => view.setUint8(at(S.saves + slot * SA_SAVE.bytes + SA_SAVE.emblems + i), b)),
    );
    for (const [flag, b] of Object.entries(values.events ?? {})) view.setUint8(at(S.event_flags + Number(flag)), b);
    return ram;
}

/** A GameMemory over `ram`, as the core hands a plugin the Dreamcast's RAM. */
export function fakeSaMemory(ram: Uint8Array): GameMemory {
    const isValidRange = (address: bigint, length: number) =>
        address >= BigInt(RAM_START) && address + BigInt(length) <= BigInt(RAM_START + RAM_BYTES);
    return {
        buildId: SA_US_BUILD,
        commandLine: [],
        moduleBase: 0n,
        isValidRange,
        read: (address, length) => {
            if (!isValidRange(address, length)) return null;
            const offset = Number(address) - RAM_START;
            return new Bytes(ram.slice(offset, offset + length));
        },
        resolveSymbol: () => null,
        refreshMappings: () => {},
    };
}
