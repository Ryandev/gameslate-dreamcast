import { guard, type Bytes, type GameState } from '@mabelguide/sdk';
import { seqlockSample, type GameMemory, type GamePlugin } from '@mabelguide/sdk/plugin';
import {
    SA_ADVERTISE as A,
    SA_BOSS_TASKS,
    SA_EVENT_FLAG_COUNT,
    SA_GAME_MODES as M,
    SA_HUD as H,
    SA_LIFE_GAUGE,
    SA_LIFE_GAUGE_STEP,
    SA_LIFE_GAUGES,
    SA_SAVE,
    SA_SCREENS,
    SA_SYMBOLS as S,
    SA_TASK,
    SA_TASK_WORK as W,
} from './addresses.js';
import { bossInStage, bossName } from './bosses.js';
import { EMBLEM_SET, EVENT_SET, SA_LAST_STORY_FLAG } from './pins.js';
import { SA_ITEM_FLAGS } from './progress.js';
import { SA_STORY_RECORD, storyCounters, storyOfRecord, type SaStoryId } from './story.js';
import { SA_TRACKED, type SaEvidenceGroup } from './evidence.js';
import { SA_MENUS, SA_STAGES, stagePlaceId } from './places.js';
import { hasLand, saRoomId } from './rooms.js';

export const SA_GAME_ID = 'sonic-adventure';
/** The US disc: IP.BIN's product number and version, as the core reads them. */
export const SA_US_BUILD = 'MK-51000.V1.005';

/* CHARACTER_SONIC .. CHARACTER_BIG (src/player/player.h), as the catalogue's variants */
export const SA_CHARACTERS = [
    'sonic',
    'eggman',
    'tails',
    'knuckles',
    'tikal',
    'amy',
    'e-102',
    'big',
] as const;

export type SaCharacter = (typeof SA_CHARACTERS)[number];

/** Each character's name as the game writes it. */
export const CHARACTER_NAMES: Readonly<Record<SaCharacter, string>> = {
    sonic: 'Sonic',
    eggman: 'Dr. Eggman',
    tails: 'Tails',
    knuckles: 'Knuckles',
    tikal: 'Tikal',
    amy: 'Amy',
    'e-102': 'E-102 Gamma',
    big: 'Big',
};

/* The HUD's values are shown as the game holds them, even past normal play (a hacked save's
 * -56 lives, the Sint8 byte 0xC8, or a clock past 99'59"59): the fail-loud rule's "The game's own value", decided
 * 2026-12-17. The build id was checked before any read, so an odd number is the game's. */
const FRAMES_PER_SECOND = 60;
const MS_PER_SECOND = 1000;
/* MENU_TRIAL_MINI_GAME (src/object/common.h) */
const MENU_TRIAL_MINI_GAME = 1;

export interface SaRaw {
    readonly gameMode: number;
    readonly demoPlaying: boolean;
    /** last_story: the last story playing */
    readonly lastStory: boolean;
    readonly stage: number;
    readonly act: number;
    readonly character: number;
    /** menu_state.trial: the Trial menu's last pick, 0 an action stage, 1 a mini game */
    readonly menuTrial: number;
    /** the hud block from hud_hidden to score (SA_HUD) */
    readonly hud: Bytes;
    /** player 1's task work from its angles to its position (SA_TASK_WORK), or null while the
     * slot is empty (no player: the menus, a load) */
    readonly player: Bytes | null;
    /** the played save's emblem bits (SA_SAVE.emblems) */
    readonly emblems: Bytes;
    /** event_flags, a byte a flag */
    readonly events: Bytes;
    /** story_records, whole: how far each story has been told (story.ts) */
    readonly storyRecords: Bytes;
    /** the story whose record player_record points at, or null while none is being told */
    readonly story: SaStoryId | null;
    /** the menus' screen on show (menuScreenShown), read only in GAME_MODE_MENU_RUN, else null */
    readonly menuScreen: number | null;
    /** the life gauge's block (SA_LIFE_GAUGE) while its task runs, or null: it keeps the last
     * fight's health after */
    readonly lifeGauge: Bytes | null;
    /** the boss's task work, as far as its position (SA_TASK_WORK), while its life gauge runs; null
     * with no gauge, no boss on a map or its task gone before the gauge */
    readonly boss: Bytes | null;
}

/* main RAM, 16 MiB, as its physical address (the low 29 bits) and the cached (P1) mirror the
 * core reads it through: a pointer the game holds may be in any mirror */
const PHYSICAL = 0x1fffffff;
const RAM_PHYSICAL = 0x0c000000;
const RAM_BYTES = 0x01000000;
const P1 = 0x80000000;

/** The P1 address of a pointer into main RAM; throws, naming the pointer, for one that points
 * anywhere else (a misread, never a player to leave out). */
export function ramAddress(pointer: number, name = 'player_work[0]'): number {
    const physical = pointer & PHYSICAL;
    if (physical < RAM_PHYSICAL || physical >= RAM_PHYSICAL + RAM_BYTES)
        throw new Error(`sonic-adventure: ${name} 0x${pointer.toString(16)} is outside main RAM`);
    return (P1 | physical) >>> 0;
}

/** The screen the menus show: the one they're at, or, once they close (SCREEN_CLOSE to
 * SCREEN_DONE, set straight after the last screen_set), the one fading out (screen.c's
 * advertise_task_step). */
export function menuScreenShown(screen: number, lastScreen: number): number {
    return screen >= SA_SCREENS.CLOSE && screen <= SA_SCREENS.DONE ? lastScreen : screen;
}

/** Whether a pointer the game holds points into main RAM. */
const inMainRam = (pointer: number): boolean => {
    const physical = pointer & PHYSICAL;
    return pointer !== 0 && physical >= RAM_PHYSICAL && physical < RAM_PHYSICAL + RAM_BYTES;
};

/** The menus' screen on show, in GAME_MODE_MENU_RUN: the menus' module is loaded then and its
 * task live (main.c starts it in GAME_MODE_MENU, the step before). Any other mode leaves the
 * module's bytes another's, so nothing is read: null. The menus' exit clears advertise_task
 * (screen_kill) a moment before game_mode leaves MENU_RUN, so a bad pointer with game_mode moved
 * on is a read across that frame: undefined, no sample. With game_mode still MENU_RUN it's a
 * misread, and throws. */
function readMenuScreen(memory: GameMemory, gameMode: number): number | null | undefined {
    if (gameMode !== M.MENU_RUN) return null;
    const stillMenus = (): boolean | undefined => {
        const mode = memory.read(BigInt(S.game_mode), 4);
        return mode ? mode.readInt32LE(0) === M.MENU_RUN : undefined;
    };
    const task = memory.read(BigInt(A.advertise_task), 4)?.readUInt32LE(0);
    if (task === undefined) return undefined;
    if (!inMainRam(task) && !stillMenus()) return undefined;
    guard(task !== 0, 'sonic-adventure: the menus run with no advertise_task');
    const extra = memory.read(BigInt(ramAddress(task, 'advertise_task') + A.task_extra), 4)?.readUInt32LE(0);
    if (extra === undefined) return undefined;
    if (!inMainRam(extra) && !stillMenus()) return undefined;
    const work = memory.read(BigInt(ramAddress(extra, "advertise_task's extra") + A.screen), 8);
    if (!work) return undefined;
    return menuScreenShown(work.readInt32LE(0), work.readInt32LE(A.last_screen - A.screen));
}

/** Player 1's work, or null for an empty slot. */
function readPlayerWork(memory: GameMemory): Bytes | null | undefined {
    const slot = memory.read(BigInt(S.player_work), 4);
    if (!slot) return undefined;
    const pointer = slot.readUInt32LE(0);
    if (pointer === 0) return null;
    return memory.read(BigInt(ramAddress(pointer)), W.bytes) ?? undefined;
}

/** The played save's emblem bits; throws for a save_slot that names no save. */
function readSaveEmblems(memory: GameMemory): Bytes | undefined {
    const slot = memory.read(BigInt(S.save_slot), 4)?.readInt32LE(0);
    if (slot === undefined) return undefined;
    if (slot < 0 || slot >= SA_SAVE.count) throw new Error(`sonic-adventure: save_slot ${slot} names no save`);
    return memory.read(BigInt(S.saves + slot * SA_SAVE.bytes + SA_SAVE.emblems), SA_SAVE.emblem_bytes) ?? undefined;
}

/** The story being told, by the record player_record points at; null for none. */
function readStory(memory: GameMemory): SaStoryId | null | undefined {
    const pointer = memory.read(BigInt(S.player_record), 4)?.readUInt32LE(0);
    if (pointer === undefined) return undefined;
    return pointer === 0 ? null : storyOfRecord(ramAddress(pointer, 'player_record') - S.story_records);
}

/* more tasks than a level holds in play (tens): a chain this long is one read as it changed */
const MOST_TASKS = 512;
const samePlace = (a: number, b: number): boolean => (a & PHYSICAL) === (b & PHYSICAL);

/** The first task of a chain with this step, or null where the chain has none. undefined, no sample, for a read that fails or a chain read as the game
 * relinked it (a pointer outside RAM, no end, or a freed task, the only kind with no step). */
function findTask(memory: GameMemory, first: number, step: number): Bytes | null | undefined {
    let at = first;
    for (let n = 0; n < MOST_TASKS; n++) {
        if (at === 0) return null;
        if (!inMainRam(at)) return undefined;
        const task = memory.read(BigInt(ramAddress(at)), SA_TASK.bytes);
        if (!task) return undefined;
        const own = task.readUInt32LE(SA_TASK.step);
        if (own === 0) return undefined;
        if (samePlace(own, step)) return task;
        at = task.readUInt32LE(SA_TASK.next);
    }
    return undefined;
}

/** The task with this step at a level, or, with a parent's step, among that task's children. */
function findPlacedTask(memory: GameMemory, place: { level: number; parent?: number }, step: number): Bytes | null | undefined {
    const first = memory.read(BigInt(S.task_levels + place.level * 4), 4)?.readUInt32LE(0);
    if (first === undefined) return undefined;
    if (place.parent === undefined) return findTask(memory, first, step);
    const parent = findTask(memory, first, place.parent);
    /* no fight's task: no child of it */
    return parent ? findTask(memory, parent.readUInt32LE(SA_TASK.child), step) : parent;
}

/** The boss's work, in a stage whose life gauge runs: read only then, as the module's steps are
 * another module's code elsewhere. */
function readBoss(memory: GameMemory, stage: number): Bytes | null | undefined {
    const place = SA_BOSS_TASKS.get(stage);
    if (!place) return null;
    const task = findPlacedTask(memory, place, place.step);
    if (!task) return task;
    const work = task.readUInt32LE(SA_TASK.work);
    /* a task the game is making or ending: no sample, as a chain it relinks */
    if (!inMainRam(work)) return undefined;
    return memory.read(BigInt(ramAddress(work)), W.bytes) ?? undefined;
}

/** The life gauge's block while the gauge's task runs in a stage, else null: nothing clears the
 * block after a fight, and the task ends itself once the bar has emptied. */
function readLifeGauge(memory: GameMemory, gameMode: number, stage: number): Bytes | null | undefined {
    if (!STAGE_MODES.has(gameMode)) return null;
    const place = SA_LIFE_GAUGES.get(stage);
    if (!place) return null;
    const gauge = findPlacedTask(memory, place, SA_LIFE_GAUGE_STEP);
    if (!gauge) return gauge;
    return memory.read(BigInt(S.life_gauge), SA_LIFE_GAUGE.bytes) ?? undefined;
}

/** One consistent read of everything the pack decodes, or null while memory can't be read. */
export function readSaRaw(memory: GameMemory): SaRaw | null {
    const frame = () =>
        memory.read(BigInt(S.hud + H.play_time), 4)?.readInt32LE(0) ?? null;
    const sampled = seqlockSample(frame, () => {
        const mode = memory.read(BigInt(S.game_mode), 4);
        const demo = memory.read(BigInt(S.demo_playing), 4);
        const last = memory.read(BigInt(S.last_story), 4);
        const stage = memory.read(BigInt(S.stage_current), 4);
        const character = memory.read(BigInt(S.character_current), 2);
        const trial = memory.read(BigInt(S.menu_trial), 1);
        const hud = memory.read(BigInt(S.hud), H.bytes);
        const player = readPlayerWork(memory);
        const emblems = readSaveEmblems(memory);
        const events = memory.read(BigInt(S.event_flags), SA_EVENT_FLAG_COUNT);
        const storyRecords = memory.read(BigInt(S.story_records), SA_STORY_RECORD.bytes * SA_STORY_RECORD.count);
        const story = readStory(memory);
        if (!mode) return null;
        const gameMode = mode.readInt32LE(0);
        const menuScreen = readMenuScreen(memory, gameMode);
        const lifeGauge = stage ? readLifeGauge(memory, gameMode, stage.readInt16LE(0)) : undefined;
        if (lifeGauge === undefined) return null;
        const boss = stage && lifeGauge ? readBoss(memory, stage.readInt16LE(0)) : null;
        if (boss === undefined) return null;
        if (!demo || !last || !stage || !character || !trial || !hud || player === undefined || !emblems || !events || !storyRecords || story === undefined || menuScreen === undefined)
            return null;
        const demoWord = demo.readUInt32LE(0);
        if (demoWord > 1) throw new Error(`sonic-adventure: demo_playing ${demoWord} isn't a Bool`);
        const lastWord = last.readUInt32LE(0);
        if (lastWord > 1) throw new Error(`sonic-adventure: last_story ${lastWord} isn't a Bool`);
        const menuTrial = trial.readUInt8(0);
        if (menuTrial > MENU_TRIAL_MINI_GAME)
            throw new Error(`sonic-adventure: menu_state.trial ${menuTrial} is no Trial menu pick`);
        return {
            gameMode,
            demoPlaying: demoWord === 1,
            lastStory: lastWord === 1,
            stage: stage.readInt16LE(0),
            act: stage.readInt16LE(2),
            character: character.readUInt16LE(0),
            menuTrial,
            hud,
            player,
            emblems,
            events,
            storyRecords,
            story,
            menuScreen,
            lifeGauge,
            boss,
        };
    });
    return sampled?.value ?? null;
}

const PHASES: ReadonlyMap<number, GameState['phase']> = new Map([
    [M.BOOT, 'loading'],
    [M.LOGO_WAIT, 'loading'],
    [M.LOGO_START, 'loading'],
    [M.LOGO, 'title'],
    [M.TITLE, 'title'],
    [M.STAGE_SELECT, 'menu'],
    [M.MENU, 'menu'],
    [M.MENU_RUN, 'menu'],
    [M.CARD_NOTICE, 'menu'],
    [M.CARD_NOTICE_RUN, 'menu'],
    [M.PAL_CHOICE, 'menu'],
    [M.PAL_CHOICE_RUN, 'menu'],
    [M.TUTORIAL, 'menu'],
    [M.TUTORIAL_RUN, 'menu'],
    [M.MOVIE, 'cutscene'],
    [M.SUMMARY, 'cutscene'],
    [M.SUMMARY_RUN, 'cutscene'],
    [M.STAFF_ROLL, 'cutscene'],
    [M.STAFF_ROLL_RUN, 'cutscene'],
    [M.ACTION, 'in_stage'],
    [M.FIELD, 'in_stage'],
    [M.TRIAL, 'in_stage'],
]);

/* the modes that run a stage */
const STAGE_MODES: ReadonlySet<number> = new Set([M.ACTION, M.FIELD, M.TRIAL]);

/** Where the game is. An attract demo plays a stage, but it's the title's loop, not the
 * player's play; the menus' card screen is the title; an event in control of a stage (hud_hidden below 0) is a cutscene. */
export function saPhase(raw: SaRaw): GameState['phase'] {
    const phase = PHASES.get(raw.gameMode);
    if (phase === undefined)
        throw new Error(`sonic-adventure: game_mode ${raw.gameMode} is no mode the game has`);
    if (raw.demoPlaying) return 'title';
    /* the card screen is the game's title, which the menus draw (card_screen.h) */
    if (raw.menuScreen === SA_SCREENS.CARD) return 'title';
    if (phase === 'in_stage' && raw.hud.readInt8(H.hud_hidden) < 0) return 'cutscene';
    return phase;
}

/** The HUD's clock, in whole milliseconds. */
export function saTimeMs(hud: Bytes): number {
    const minutes = hud.readInt8(H.time_minutes);
    const seconds = hud.readInt8(H.time_seconds);
    const frames = hud.readInt8(H.time_frames);
    return (
        (minutes * 60 + seconds) * MS_PER_SECOND +
        Math.floor((frames * MS_PER_SECOND) / FRAMES_PER_SECOND)
    );
}

/* stage_group (src/stage/stage.c): the action stages and bosses run to 25, the adventure fields
 * from 26 to 34 (STAGE_PAST), the mini-games from 35 to 38, the Chao gardens and race after */
const ACTION_LAST = 25;
const FIELD_LAST = 34;
const MINI_GAME_LAST = 38;
/* Sky Chase: the HUD draws no clock (hud_draw_timer) */
const SKY_CHASE: ReadonlySet<number> = new Set([36, 37]);
const CHARACTER_BIG = 7;
/* the board runs (hud/board.c's board_active): Sand Hill, and Ice Cap's third act in a trial */
const SAND_HILL = 38;
const ICE_CAP = 8;
const ICE_CAP_BOARD_ACT = 2;

/** Whether the stage has acts, as an action stage or a mini-game: in a field `act_current` is
 * the field's area, not an act. A stage number with no stage has no known kind, so neither its
 * act nor its clock is shown (unknown, not a guess). */
function hasActs(stage: number): boolean {
    if (!SA_STAGES.has(stage)) return false;
    return stage <= ACTION_LAST || (stage > FIELD_LAST && stage <= MINI_GAME_LAST);
}

/** Whether the HUD draws the score where its clock would be: a board run (Sand Hill, or Ice
 * Cap's third act in a trial) while the Trial menu's last pick is a mini game (hud.c's
 * hud_draw_timer; it reads that pick in any game mode, as this does). */
function boardScoreShown(raw: SaRaw): boolean {
    const board =
        raw.stage === SAND_HILL ||
        (raw.stage === ICE_CAP && raw.act === ICE_CAP_BOARD_ACT && raw.gameMode === M.TRIAL);
    return board && raw.menuTrial === MENU_TRIAL_MINI_GAME;
}

/** Whether the HUD's clock runs and is drawn: not in a field or a garden (time_step skips them),
 * not in Sky Chase or for Big (hud_draw_timer draws nothing), not where it draws the score. */
function clockShown(raw: SaRaw): boolean {
    return (
        hasActs(raw.stage) &&
        !SKY_CHASE.has(raw.stage) &&
        raw.character !== CHARACTER_BIG &&
        !boardScoreShown(raw)
    );
}

/** The lives' counter: the played character's own (`lives-tails`), whose icon is the face the
 * HUD draws beside them; plain `lives`, with no face, when the character isn't known (a number
 * that is no character, or the character group not tracked). */
export const livesCounterId = (character: SaCharacter | undefined): string => (character ? `lives-${character}` : 'lives');

function hudCounters(raw: SaRaw, tracked: ReadonlySet<SaEvidenceGroup>, character: SaCharacter | undefined): Record<string, number> {
    const hud = raw.hud;
    const out: Record<string, number> = {};
    if (tracked.has('rings')) out['rings'] = hud.readInt16LE(H.rings);
    /* a Sint8: a loss at 0 goes to -1, the game over */
    if (tracked.has('lives')) out[livesCounterId(character)] = hud.readInt8(H.lives);
    if (tracked.has('time') && clockShown(raw)) out['time'] = saTimeMs(hud);
    /* the score is drawn only on a board run picked as a mini game; elsewhere the game keeps it
     * for the results screen alone, unseen while playing */
    if (tracked.has('score') && boardScoreShown(raw))
        out['score'] = hud.readInt32LE(H.score);
    return out;
}

/** Whether the game draws a boss's bar: not with the HUD hidden (life_gauge_draw). */
const bossBarShown = (raw: SaRaw): boolean => raw.lifeGauge !== null && raw.hud.readInt8(H.hud_hidden) >= 0;

/** The boss's health and the full bar's, in the bar's units (E-105 loses it by halves), while the
 * game shows its bar. A last hit can take it below 0, where the bar is empty as at 0. */
function bossCounters(raw: SaRaw, tracked: ReadonlySet<SaEvidenceGroup>): Record<string, number> {
    if (!tracked.has('boss-health') || !raw.lifeGauge || !bossBarShown(raw)) return {};
    return {
        'boss-health': Math.max(0, raw.lifeGauge.readFloatLE(SA_LIFE_GAUGE.health)),
        'boss-health-full': raw.lifeGauge.readInt8(SA_LIFE_GAUGE.units),
    };
}

/** The character played, as a variant id, or undefined for a number that is no character: a
 * variant must be one the catalogue declares, so that number goes out as the `character` counter
 * instead ("character #8"), and the rest of the state is kept (the index exception of "The game's
 * own value"). */
export function findSaCharacter(character: number): SaCharacter | undefined {
    return SA_CHARACTERS[character];
}

const ANGLE_TURN = 0x10000;
const DEGREES_TURN = 360;

/** Where player 1 stands, on the act's map: in an act with land (a layer to put them on) while
 * their slot holds a task. The yaw is the low 16 bits of ang.y, a turn being 0x10000. */
export function saPosition(raw: SaRaw): GameState['position'] {
    if (!raw.player || !hasLand(raw.stage, raw.act)) return null;
    const p = raw.player;
    const yaw = p.readInt32LE(W.ang_y) & (ANGLE_TURN - 1);
    return {
        x: p.readFloatLE(W.pos),
        y: p.readFloatLE(W.pos + 4),
        z: p.readFloatLE(W.pos + 8),
        headingDeg: (yaw * DEGREES_TURN) / ANGLE_TURN,
        roomId: saRoomId(raw.stage, raw.act),
    };
}

/** The boss on the act's map while the game shows its bar, named as the game names it on the screen
 * as the fight starts (boss_name_create). Its health is in whole units, a half left as one: E-105's
 * halves are in Inventory. No facing is sent: each boss's module turns its model its own way. */
function bossOnMap(raw: SaRaw, tracked: ReadonlySet<SaEvidenceGroup>): Pick<GameState, 'enemies'> {
    const boss = bossInStage(raw.stage);
    if (!tracked.has('boss-health') || !raw.lifeGauge || !raw.boss || !boss || !bossBarShown(raw) || !hasLand(raw.stage, raw.act)) return {};
    const full = raw.lifeGauge.readInt8(SA_LIFE_GAUGE.units);
    return {
        enemies: [
            {
                id: `boss-${boss.id}`,
                label: bossName(boss),
                x: raw.boss.readFloatLE(W.pos),
                y: raw.boss.readFloatLE(W.pos + 4),
                z: raw.boss.readFloatLE(W.pos + 8),
                roomId: saRoomId(raw.stage, raw.act),
                health: {
                    left: Math.ceil(Math.max(0, raw.lifeGauge.readFloatLE(SA_LIFE_GAUGE.health))),
                    ...(full > 0 ? { full } : {}),
                },
                boss: true,
            },
        ],
    };
}

const byteList = (bytes: Bytes): number[] => {
    const out: number[] = [];
    for (let i = 0; i < bytes.length; i++) out.push(bytes.readUInt8(i));
    return out;
};

/** The save's emblem bits and the event flags, as the pins' conditions read them (pins.ts). */
function saFlagSets(raw: SaRaw, tracked: ReadonlySet<SaEvidenceGroup>): Pick<GameState, 'flagSets'> {
    const sets: Record<string, number[]> = {};
    if (tracked.has('emblems')) sets[EMBLEM_SET] = byteList(raw.emblems);
    if (tracked.has('events')) sets[EVENT_SET] = byteList(raw.events);
    return Object.keys(sets).length ? { flagSets: sets } : {};
}

/** The Emblems counter: the game counts every set bit of the save's emblems. */
function emblemCount(raw: SaRaw, tracked: ReadonlySet<SaEvidenceGroup>): Record<string, number> {
    if (!tracked.has('emblems')) return {};
    let count = 0;
    for (const byte of byteList(raw.emblems)) for (let b = byte; b !== 0; b >>= 1) count += b & 1;
    return { emblems: count };
}

/** How far each story has been told, for Missions' Next (walkthrough.ts). */
function storyPlaces(raw: SaRaw, tracked: ReadonlySet<SaEvidenceGroup>): Record<string, number> {
    return tracked.has('story') ? storyCounters(raw.storyRecords, raw.story) : {};
}

/** The characters playable and the upgrades taken, as Inventory's items (progress.ts). */
function saInventory(raw: SaRaw, tracked: ReadonlySet<SaEvidenceGroup>): Pick<GameState, 'inventory'> {
    if (!tracked.has('events')) return {};
    return { inventory: SA_ITEM_FLAGS.filter(([, flag]) => raw.events.readUInt8(flag) !== 0).map(([id]) => id) };
}

/** The state for one read: the groups `tracked` leaves out aren't in it (unknown, not 0). */
export function saState(
    raw: SaRaw,
    asOf: number,
    tracked: ReadonlySet<SaEvidenceGroup> = SA_TRACKED,
): GameState {
    const phase = saPhase(raw);
    const provenance = { source: 'ram' as const, asOf };
    /* a stage's own cutscene is still that stage; a demo's stage isn't the player's */
    const inStage = STAGE_MODES.has(raw.gameMode) && !raw.demoPlaying;
    if (!inStage) {
        return {
            phase,
            provenance,
            locationId: SA_MENUS.id,
            position: null,
            objectives: {},
            flags: {},
        };
    }
    const variant = tracked.has('character') ? findSaCharacter(raw.character) : undefined;
    const counters = hudCounters(raw, tracked, variant);
    /* Sky Chase's two acts are two places already */
    if (hasActs(raw.stage) && !SKY_CHASE.has(raw.stage)) counters['act'] = raw.act + 1;
    if (tracked.has('character') && variant === undefined) counters['character'] = raw.character;
    return {
        phase,
        provenance,
        locationId: stagePlaceId(raw.stage),
        ...(variant !== undefined ? { variant } : {}),
        position: tracked.has('position') ? saPosition(raw) : null,
        counters: { ...counters, ...bossCounters(raw, tracked), ...emblemCount(raw, tracked), ...storyPlaces(raw, tracked) },
        ...bossOnMap(raw, tracked),
        ...saFlagSets(raw, tracked),
        ...saInventory(raw, tracked),
        objectives: {},
        flags: tracked.has('last-story') ? { [SA_LAST_STORY_FLAG]: raw.lastStory } : {},
    };
}

export const saSource: GamePlugin = {
    gameId: SA_GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats', 'map_2d'],
    supportedBuildIds: new Map([[SA_US_BUILD, { region: 'Sonic Adventure (US, MK-51000 V1.005)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readSaRaw(memory);
            return raw ? saState(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
