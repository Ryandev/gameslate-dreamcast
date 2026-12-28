/*
 * Where Sonic Adventure (MK-51000.V1.005, the US disc) keeps what the pack reads: globals of
 * 1ST_READ.BIN, which the boot loads at 0x8C010000 and which stays in RAM.
 *
 * Source: reshaped/sonic-adventure at 34f90f764abfc1779edb28e277845fa86732a395, a matching
 * decompilation of the US 1.005 release: config/us/1st_read/symbols.txt for the addresses, the
 * declarations in src/stage/stage.h, src/main.h, src/progress/demo.h and src/object/common.h
 * (menu_state) for the types (SHC: int,
 * an enum and Bool are 4 bytes; Sint8 1, Sint16 2). Its target's orig/1ST_READ.BIN sha256
 * (45bc5d3c25dcfe2cc2c5701311d46783f33e4daa44a951cd9896724d66f0367a, config/us/SHA256SUMS)
 * matches the boot file read from the maintainer's disc on the PC (2026-12-14), but no build was
 * recorded, so these are leads (memory-offsets.md, "Target hashes are not a build"), each
 * confirmed on the game's own screen before its group ships (evidence.ts, the README's
 * Verification). CodeBreaker's US codes name the same lives, time and rings (lead only).
 */

/** Globals, from config/us/1st_read/symbols.txt. */
export const SA_SYMBOLS = {
    /* enum game_mode (src/main.h, the US values): what the main loop runs */
    game_mode: 0x8c760970,
    /* Bool: set while an attract demo runs; the boot and the menus clear it */
    demo_playing: 0x8c1bfe20,
    /* Bool (src/progress/progress.h): set while the last story plays; ADVERTISE's advertise_apply
     * sets it from the story picked, main.c clears it as the menus open, and loader.c's
     * loader_read_set reads the act's `…L.BIN` set file while it's set */
    last_story: 0x8c1c001c,
    /* Sint16 each: the stage and act the game is in (src/stage/stage.h's STAGE_ ids) */
    stage_current: 0x8c7493ba,
    act_current: 0x8c7493bc,
    /* Uint16: CHARACTER_SONIC .. CHARACTER_BIG (src/player/player.h) */
    character_current: 0x8c7493c8,
    /* Uint8, menu_state.trial (src/object/common.h, menu_state at 0x8c78b450 in the symbols, its
     * fields Uint8 all_open[1] then Uint8 trial[1], so trial is its second byte): the Trial menu's last pick, MENU_TRIAL_STAGE 0 or MENU_TRIAL_MINI_GAME 1; with a
     * board run (hud/board.c's board_active) it decides whether the HUD draws the clock or the
     * score (hud.c's hud_draw_board_score) */
    menu_trial: 0x8c78b451,
    /* the hud block, one read: hud_hidden (Sint8, below 0 while an event is in control) through
     * score (int) */
    hud: 0x8c752bdd,
    /* struct task_work *player_work[PLAYER_COUNT] (src/player/player.h): each player slot's task
     * work, null while the slot is empty; slot 0 is the player's */
    player_work: 0x8c78c608,
    /* struct save saves[SAVE_COUNT] (src/save/save.h, SAVE_COUNT 3): the card's files */
    saves: 0x8c7989a0,
    /* int (src/save/card.h): which of saves the game plays */
    save_slot: 0x8c161ca4,
    /* Uint8 event_flags[FLAG_COUNT] (src/progress/progress.h, FLAG_COUNT 512): a byte a flag,
     * which event_flag_check reads as != 0 */
    event_flags: 0x8c799920,
    /* struct story_record *player_record (src/progress/progress.c): the record in story_records of
     * the story being played, null while none is (story_clear) */
    player_record: 0x8c754bf0,
    /* struct story_record story_records[8] (src/progress/progress.h), story.ts's layout: how far
     * each story has been told, by its character's number, the last story as Tikal's */
    story_records: 0x8c799b20,
    /* struct task *task_levels[TASK_LEVELS] (src/system/task.c): the first task of each level */
    task_levels: 0x8c79f04c,
    /* the life gauge's block (src/hud/life_gauge.c), one read: life_gauge_health (Float), the
     * boss's health in units, through life_gauge_units (Sint8), the full bar's */
    life_gauge: 0x8c7a50e8,
} as const;

/** Offsets into the block read from SA_SYMBOLS.life_gauge, each its own global in symbols.txt. */
export const SA_LIFE_GAUGE = {
    health: 0x0 /* 0x8c7a50e8, Float */,
    units: 0xc /* 0x8c7a50f4, Sint8 */,
    bytes: 0xd,
} as const;

/** struct task (src/system/task.h): next, prev, parent, child, step, draw, destructor, placement and
 * work, a pointer each (offsetof over the decomp's headers, gcc -m32, REGION_US, 2026-12-25). */
export const SA_TASK = { next: 0x0, child: 0xc, step: 0x10, work: 0x20, bytes: 0x24 } as const;

/** life_gauge_step, the step of the task that draws the gauge (its code is in 1ST_READ.BIN). */
export const SA_LIFE_GAUGE_STEP = 0x8c0f2228;
/** Where a stage's life gauge goes: its level, and, where it's a child of the fight's own task
 * (life_gauge_create_child), that task's step, from its module's symbols.txt. */
interface GaugePlace {
    readonly level: number;
    readonly parent?: number;
}
/* life_gauge_create's level, the gauge a task of its own */
const OWN: GaugePlace = { level: 6 };
/** Where a fight's boss is: its task's level, its step while the gauge runs, and, where it's a
 * child of the fight's own task, that task's step. Its work's pos is where the game places its
 * model; a motion can carry the model away from there (README, Can be wrong). */
interface BossPlace {
    readonly level: number;
    readonly step: number;
    readonly parent?: number;
}
/** The bosses with a life gauge, by stage: each the step whose code copies the boss's health to
 * life_gauge_health, from its module's symbols.txt, at the level its task_create names; the three
 * a set file places, at the level of their kind in the act's object list (tools/disc.test.ts).
 * Sky Chase's carrier has no map to stand on. */
export const SA_BOSS_TASKS: ReadonlyMap<number, BossPlace> = new Map([
    [2, { level: 3, step: 0x0c902a72 /* e103_run */ }],
    [5, { level: 3, step: 0x0c902200 /* e104_run */ }],
    [12, { level: 2, step: 0x0c9153ea /* e105.c's step */ }],
    [15, { level: 2, step: 0x0c9023ce /* chaos0_boss_step */ }],
    [16, { level: 2, step: 0x0c902ed6 /* chaos2_boss_step */ }],
    [17, { level: 1, step: 0x0c900e20 /* b_chaos4/boss.c's step */ }],
    [18, { level: 2, step: 0x0c902598 /* chaos6_boss_step */ }],
    [19, { level: 0, parent: 0x0c917300 /* chaos7_fight_step */, step: 0x0c916560 /* chaos7_boss_step */ }],
    [20, { level: 1, step: 0x0c9006c0 /* egg_hornet_step */ }],
    [21, { level: 1, step: 0x0c900c00 /* egg_walker_step */ }],
    [22, { level: 1, step: 0x0c900980 /* egg_viper_step */ }],
    [23, { level: 2, step: 0x0c902740 /* erobo_step */ }],
    [24, { level: 2, step: 0x0c90140a /* b_e101/boss.c's step */ }],
    [25, { level: 2, step: 0x0c902ec0 /* e101_mk2_step */ }],
]);
/** The stages whose code makes a life gauge. */
export const SA_LIFE_GAUGES: ReadonlyMap<number, GaugePlace> = new Map([
    [2 /* Windy Valley: E-103, stg02/e103.c */, OWN],
    [5 /* Red Mountain: E-104, stg05/e104.c */, OWN],
    [12 /* Hot Shelter: E-105, stg12/e105.c */, OWN],
    [15 /* Chaos 0 */, OWN],
    [16 /* Chaos 2 */, OWN],
    [17 /* Chaos 4 */, OWN],
    [18 /* Chaos 6 */, OWN],
    [19 /* Perfect Chaos */, { level: 0, parent: 0x0c917300 /* chaos7_fight_step */ }],
    [20 /* Egg Hornet */, OWN],
    [21 /* Egg Walker */, OWN],
    [22 /* Egg Viper */, OWN],
    [23 /* ZERO */, OWN],
    [24 /* E-101 Beta */, OWN],
    [25 /* E-101R */, OWN],
    [37 /* Sky Chase Act 2 (the first act's carrier never arrives) */, { level: 2, parent: 0x0c9042a0 /* carrier_step */ }],
]);

/** struct save (src/save/save.h), its offsets and size from offsetof and sizeof over the
 * decomp's headers (gcc -m32, the decomp's own clangd target, i686: no field of struct save is
 * wider than 4 bytes, so SHC lays it out alike): Uint8 emblems[EMBLEM_BYTES] (17), emblem n
 * being bit n % 8 of byte n / 8 (src/progress/emblem.c's emblem_check). */
export const SA_SAVE = {
    emblems: 0x240,
    emblem_bytes: 17,
    bytes: 0x4a0,
    count: 3,
} as const;

/** progress.h's FLAG_COUNT. */
export const SA_EVENT_FLAG_COUNT = 512;

/** struct task_work (src/system/task.h): mode, submode, id, tick (1 byte each), flags, timer
 * (Sint16), vars (12 bytes), ang (struct angles: Angle x, y, z, Sint32 each, 0x10000 a turn),
 * pos (NJS_POINT3: Float x, y, z). */
export const SA_TASK_WORK = {
    ang_y: 0x18,
    pos: 0x20,
    bytes: 0x2c,
} as const;

/** Offsets into the hud block read from SA_SYMBOLS.hud, each its own global in symbols.txt. */
export const SA_HUD = {
    hud_hidden: 0x0 /* 0x8c752bdd, Sint8 */,
    lives_shown: 0x1 /* 0x8c752bde, Sint8: negative while the lives are hidden */,
    rings_shown: 0x2 /* 0x8c752bdf, Sint8: negative while the rings are hidden */,
    lives: 0x3 /* 0x8c752be0, Sint8 */,
    time_minutes: 0x4 /* 0x8c752be1, Sint8 */,
    time_seconds: 0x5 /* 0x8c752be2, Sint8 */,
    time_frames: 0x6 /* 0x8c752be3, Sint8: 60 to a second */,
    rings: 0x7 /* 0x8c752be4, Sint16 */,
    play_time: 0xb /* 0x8c752be8, int: steps played, every game mode (the seqlock's clock) */,
    score: 0x13 /* 0x8c752bf0, int */,
    bytes: 0x17,
} as const;

/** The menus' own task, in ADVERTISE.PRS (the menus' module, loaded for GAME_MODE_MENU and
 * GAME_MODE_MENU_RUN only; in other modes these bytes are another module's): advertise_task from
 * config/us/advertise/symbols.txt, a struct task * (src/system/task.h) whose extra holds a
 * struct advertise_work (modules/advertise/screen.h). The offsets by offsetof over the decomp's
 * headers (gcc -m32, REGION_US, 2026-12-21); 0x2c is also the decomp's own note on
 * advertise_task_step's load, MOV.L @(44,R4). */
export const SA_ADVERTISE = {
    advertise_task: 0x8c9610cc,
    /* struct task's extra */
    task_extra: 0x2c,
    /* struct advertise_work's screen (int): the screen the menus are at, SCREEN_CLOSE on as they close */
    screen: 0x4,
    /* its last_screen (int): the screen before, the one fading out as the menus close */
    last_screen: 0x8,
} as const;

/** enum screen (modules/advertise/screen.h, US), the values the pack tells apart. The card
 * screen is the game's title (card_screen.h); RAM's screen_creates table (0x8c941300) holds
 * card_screen_create (0x8c9094e0) at index 6 in the shared saves' Emblem Results dumps. */
export const SA_SCREENS = {
    CARD: 6,
    CLOSE: 14,
    CLOSED: 15,
    DONE: 16,
} as const;

/** enum game_mode, the US branch of src/main.h. */
export const SA_GAME_MODES = {
    BOOT: 0,
    LOGO: 1,
    TITLE: 2,
    STAGE_SELECT: 3,
    ACTION: 4,
    FIELD: 5,
    MOVIE: 8,
    TRIAL: 9,
    MENU: 10,
    MENU_RUN: 11,
    CARD_NOTICE: 12,
    CARD_NOTICE_RUN: 13,
    SUMMARY: 16,
    SUMMARY_RUN: 17,
    TUTORIAL: 18,
    TUTORIAL_RUN: 19,
    STAFF_ROLL: 20,
    STAFF_ROLL_RUN: 21,
    PAL_CHOICE: 22,
    PAL_CHOICE_RUN: 23,
    LOGO_WAIT: 24,
    LOGO_START: 25,
} as const;
