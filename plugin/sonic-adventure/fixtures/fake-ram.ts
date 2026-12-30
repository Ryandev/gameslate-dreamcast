import { Bytes } from '@mabelguide/sdk';
import type { GameMemory } from '@mabelguide/sdk/plugin';
import { SA_ADVERTISE as A, SA_HUD as H, SA_LIFE_GAUGE, SA_SAVE, SA_SYMBOLS as S, SA_TASK, SA_TASK_WORK as W } from '../addresses.js';
import { SA_US_BUILD } from '../source.js';
import { SA_STORY_RECORD } from '../story.js';

/* Hand-made RAM for tests: the globals the pack reads, set as a test says, no game data. */

const RAM_START = 0x8c000000;
const RAM_BYTES = 16 * 1024 * 1024;

export interface FakeSaRam {
    gameMode?: number;
    demoPlaying?: number;
    /** last_story, the Bool's whole word */
    lastStory?: number;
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
    /** advertise_task as the game holds it; the menus' task is placed at MENUS_TASK, its work at
     * MENUS_WORK, unless it says 0 or another pointer */
    menusPointer?: number;
    /** the menus' task's extra as the game holds it; MENUS_WORK unless said */
    menusExtra?: number;
    /** the menus' work's screen and last_screen (enum screen): mode select (7) and the card
     * screen (6) unless said, so a read of the wrong one shows */
    menuScreen?: number;
    lastScreen?: number;
    /** the tasks of each level, first to last */
    tasks?: Readonly<Record<number, readonly FakeTask[]>>;
    /** each story's record by its number (story_records' index): its section and seq */
    stories?: Readonly<Record<number, readonly [section: number, seq: number]>>;
    /** player_record as the game holds it: a story's number, or a pointer; null (0) unless said */
    playedStory?: number;
    playedPointer?: number;
    /** life_gauge_health and life_gauge_units; 2 and 9 unless said, as an earlier fight left them */
    bossHealth?: number;
    bossUnits?: number;
}

/** A task: its step, its children, and its work: where it stands, or the pointer the game holds for it. */
export interface FakeTask {
    step: number;
    children?: readonly FakeTask[];
    work?: readonly [number, number, number] | number;
}

/* where the fake tasks sit, one after another */
export const TASKS = 0x8c400000;
/* and their works, each task's by its number */
export const TASK_WORKS = 0x8c440000;

/* where the fake menus' task and its work sit (spots the pack reads nothing else from) */
export const MENUS_TASK = 0x8c600000;
export const MENUS_WORK = 0x8c600100;
const SCREEN_MODE = 7;
const SCREEN_CARD = 6;

/* where the fake player's task_work sits (a spot the pack reads nothing else from) */
export const PLAYER_TASK = 0x8c500000;

/** Main RAM from 0x8C000000 holding `values`, little-endian. */
export function fakeSaRam(values: FakeSaRam = {}): Uint8Array {
    const ram = new Uint8Array(RAM_BYTES);
    const view = new DataView(ram.buffer);
    const at = (address: number) => address - RAM_START;
    view.setInt32(at(S.game_mode), values.gameMode ?? 4, true);
    view.setUint32(at(S.demo_playing), values.demoPlaying ?? 0, true);
    view.setUint32(at(S.last_story), values.lastStory ?? 0, true);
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
    view.setUint32(at(A.advertise_task), values.menusPointer ?? MENUS_TASK, true);
    view.setUint32(at(MENUS_TASK + A.task_extra), values.menusExtra ?? MENUS_WORK, true);
    view.setInt32(at(MENUS_WORK + A.screen), values.menuScreen ?? SCREEN_MODE, true);
    view.setInt32(at(MENUS_WORK + A.last_screen), values.lastScreen ?? SCREEN_CARD, true);
    view.setFloat32(at(S.life_gauge + SA_LIFE_GAUGE.health), values.bossHealth ?? 2, true);
    view.setInt8(at(S.life_gauge + SA_LIFE_GAUGE.units), values.bossUnits ?? 9);
    for (const [n, [section, seq]] of Object.entries(values.stories ?? {})) {
        const record = at(S.story_records + Number(n) * SA_STORY_RECORD.bytes);
        view.setInt16(record + SA_STORY_RECORD.section, section, true);
        view.setInt16(record + SA_STORY_RECORD.seq, seq, true);
    }
    const played = values.playedStory === undefined ? 0 : S.story_records + values.playedStory * SA_STORY_RECORD.bytes;
    view.setUint32(at(S.player_record), values.playedPointer ?? played, true);
    let task = TASKS;
    const chain = (tasks: readonly FakeTask[]): number => {
        const places = tasks.map(() => (task += SA_TASK.bytes));
        tasks.forEach((t, i) => {
            const place = places[i] ?? 0;
            view.setUint32(at(place + SA_TASK.next), places[i + 1] ?? 0, true);
            view.setUint32(at(place + SA_TASK.step), t.step, true);
            view.setUint32(at(place + SA_TASK.child), chain(t.children ?? []), true);
            const work = TASK_WORKS + W.bytes * ((place - TASKS) / SA_TASK.bytes);
            view.setUint32(at(place + SA_TASK.work), typeof t.work === 'number' ? t.work : t.work ? work : 0, true);
            if (typeof t.work === 'object') t.work.forEach((v, n) => view.setFloat32(at(work + W.pos + 4 * n), v, true));
        });
        return places[0] ?? 0;
    };
    for (const [level, tasks] of Object.entries(values.tasks ?? {})) view.setUint32(at(S.task_levels + Number(level) * 4), chain(tasks), true);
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
