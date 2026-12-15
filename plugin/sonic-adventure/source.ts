import type { Bytes, GameState } from '@gameslate/sdk';
import { seqlockSample, type GameMemory, type GamePlugin } from '@gameslate/sdk/plugin';
import { SA_GAME_MODES as M, SA_HUD as H, SA_SYMBOLS as S } from './addresses.js';
import { SA_TRACKED, type SaEvidenceGroup } from './evidence.js';
import { getStagePlace, SA_MENUS } from './places.js';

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

/* what the HUD's clock can show: 99'59"59 */
const MAX_MINUTES = 99;
const MAX_SECONDS = 59;
const FRAMES_PER_SECOND = 60;
const MS_PER_SECOND = 1000;
/* lives are a Sint8: a loss at 0 goes to -1 (the game over), a gain past 127 stays at 127 */
const MIN_LIVES = -1;
const MAX_LIVES = 127;
const MAX_RINGS = 0x7fff;
const MAX_SCORE = 0x7fffffff;
const MAX_ACT = 7;
/* MENU_TRIAL_MINI_GAME (src/object/common.h) */
const MENU_TRIAL_MINI_GAME = 1;

export interface SaRaw {
    readonly gameMode: number;
    readonly demoPlaying: boolean;
    readonly stage: number;
    readonly act: number;
    readonly character: number;
    /** menu_state.trial: the Trial menu's last pick, 0 an action stage, 1 a mini game */
    readonly menuTrial: number;
    /** the hud block from hud_hidden to score (SA_HUD) */
    readonly hud: Bytes;
}

/** One consistent read of everything the pack decodes, or null while memory can't be read. */
export function readSaRaw(memory: GameMemory): SaRaw | null {
    const frame = () =>
        memory.read(BigInt(S.hud + H.play_time), 4)?.readInt32LE(0) ?? null;
    const sampled = seqlockSample(frame, () => {
        const mode = memory.read(BigInt(S.game_mode), 4);
        const demo = memory.read(BigInt(S.demo_playing), 4);
        const stage = memory.read(BigInt(S.stage_current), 4);
        const character = memory.read(BigInt(S.character_current), 2);
        const trial = memory.read(BigInt(S.menu_trial), 1);
        const hud = memory.read(BigInt(S.hud), H.bytes);
        if (!mode || !demo || !stage || !character || !trial || !hud) return null;
        const demoWord = demo.readUInt32LE(0);
        if (demoWord > 1) throw new Error(`sonic-adventure: demo_playing ${demoWord} isn't a Bool`);
        const menuTrial = trial.readUInt8(0);
        if (menuTrial > MENU_TRIAL_MINI_GAME)
            throw new Error(`sonic-adventure: menu_state.trial ${menuTrial} is no Trial menu pick`);
        return {
            gameMode: mode.readInt32LE(0),
            demoPlaying: demoWord === 1,
            stage: stage.readInt16LE(0),
            act: stage.readInt16LE(2),
            character: character.readUInt16LE(0),
            menuTrial,
            hud,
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
 * player's play; an event in control of a stage (hud_hidden below 0) is a cutscene. */
export function saPhase(raw: SaRaw): GameState['phase'] {
    const phase = PHASES.get(raw.gameMode);
    if (phase === undefined)
        throw new Error(`sonic-adventure: game_mode ${raw.gameMode} is no mode the game has`);
    if (raw.demoPlaying) return 'title';
    if (phase === 'in_stage' && raw.hud.readInt8(H.hud_hidden) < 0) return 'cutscene';
    return phase;
}

/** A field read within the range the game holds it in, or a throw naming the field. */
function bounded(name: string, value: number, min: number, max: number): number {
    if (value < min || value > max)
        throw new Error(`sonic-adventure: ${name} ${value} is outside ${min}..${max}`);
    return value;
}

/** The HUD's clock, in whole milliseconds. */
export function saTimeMs(hud: Bytes): number {
    const minutes = bounded('time_minutes', hud.readInt8(H.time_minutes), 0, MAX_MINUTES);
    const seconds = bounded('time_seconds', hud.readInt8(H.time_seconds), 0, MAX_SECONDS);
    const frames = bounded('time_frames', hud.readInt8(H.time_frames), 0, FRAMES_PER_SECOND - 1);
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
 * the field's area, not an act. */
function hasActs(stage: number): boolean {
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

function hudCounters(raw: SaRaw, tracked: ReadonlySet<SaEvidenceGroup>): Record<string, number> {
    const hud = raw.hud;
    const out: Record<string, number> = {};
    if (tracked.has('rings'))
        out['rings'] = bounded('rings', hud.readInt16LE(H.rings), 0, MAX_RINGS);
    if (tracked.has('lives'))
        out['lives'] = bounded('lives', hud.readInt8(H.lives), MIN_LIVES, MAX_LIVES);
    if (tracked.has('time') && clockShown(raw)) out['time'] = saTimeMs(hud);
    /* the score is drawn only on a board run picked as a mini game; elsewhere the game keeps it
     * for the results screen alone, unseen while playing */
    if (tracked.has('score') && boardScoreShown(raw))
        out['score'] = bounded('score', hud.readInt32LE(H.score), 0, MAX_SCORE);
    return out;
}

/** The character played, as a variant id; throws on a number that is no character. */
export function saCharacter(character: number): string {
    const id = SA_CHARACTERS[character];
    if (id === undefined) throw new Error(`sonic-adventure: character ${character} is no character`);
    return id;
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
    const counters = hudCounters(raw, tracked);
    const act = bounded('act_current', raw.act, 0, MAX_ACT) + 1;
    /* Sky Chase's two acts are two places already */
    if (hasActs(raw.stage) && !SKY_CHASE.has(raw.stage)) counters['act'] = act;
    return {
        phase,
        provenance,
        locationId: getStagePlace(raw.stage).id,
        ...(tracked.has('character') ? { variant: saCharacter(raw.character) } : {}),
        position: null,
        counters,
        objectives: {},
        flags: {},
    };
}

export const saSource: GamePlugin = {
    gameId: SA_GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats'],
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
