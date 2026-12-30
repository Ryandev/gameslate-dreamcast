import type { Condition } from '@mabelguide/sdk';
import { eventFlag } from '../pins.js';
import { getPlaceName, stagePlaceId } from '../places.js';
import { stageCharacters } from '../progress.js';
import { actName } from '../rooms.js';
import type { SaCharacter } from '../source.js';
import type { SetEntry } from './sets.js';

/*
 * Where a field's ways out lead: into the action stages, from field to field, and between a
 * field's areas. From reshaped/sonic-adventure (facts only): each field's scene_change.c (what an
 * entry's angles name, and who may go), and the trains, winds, mine carts, lifts and warp
 * that send the player on by themselves (modules/adv00's train.c and elevators.c, adv02's train.c,
 * truck.c and windy.c, adv0100's egg_lift.c, adv0130's egg_warp.c). Steps are the US build's
 * (config/us). Left out: the monorail and the lift inside the Egg Carrier, which are placed at 0
 * and not where they stand; the boat and the rafts, which run only while the story has them; and
 * the lookout's elevator, which opens for one fight.
 */

export interface Exit {
    readonly label: string;
    /** who it takes: everyone when absent */
    readonly shownTo?: readonly SaCharacter[];
    readonly context?: string;
    /** when it leads there, for one that leads elsewhere otherwise */
    readonly when?: Condition;
}

const STAGE = {
    windyValley: 2,
    speedHighway: 4,
    redMountain: 5,
    skyDeck: 6,
    lostWorld: 7,
    iceCap: 8,
    finalEgg: 10,
    hotShelter: 12,
    stationSquare: 26,
    eggCarrier: 29,
    eggCarrierInside: 32,
    mysticRuins: 33,
    past: 34,
    sandHill: 38,
    stationSquareGarden: 39,
    eggCarrierGarden: 40,
    mysticRuinsGarden: 41,
} as const;
/* mystic_ruins.h's acts */
const MR_STATION = 0;
const MR_ISLAND = 1;
const MR_JUNGLE = 2;
const MR_BASE = 3;

/** Every way of the story's that isn't open from its start. */
const OPENS_LATER = 'It opens during the story.';

/** progress.h's FLAG_<character>_EC_TRANSFORM: the Egg Carrier has changed shape. */
const TRANSFORM_FLAGS: ReadonlyArray<readonly [SaCharacter, number]> = [
    ['sonic', 145],
    ['tails', 208],
    ['knuckles', 268],
    ['amy', 330],
    ['e-102', 392],
    ['big', 457],
];
const transformed = (yes: boolean): Condition => ({
    any: TRANSFORM_FLAGS.map(([variant, flag]) => ({ all: [{ variant }, yes ? eventFlag(flag) : { not: eventFlag(flag) }] })),
});

/** A stage by its place's name, shown to the characters whose story plays it. */
function toStage(stage: number, more: Omit<Exit, 'label'> = {}): Exit {
    const who = stageCharacters(stage);
    return { label: `To ${getPlaceName(stagePlaceId(stage))}`, ...(who ? { shownTo: who } : {}), ...more };
}

/** An area of the same field, as its map layer is named. */
function toArea(stage: number, act: number, more: Omit<Exit, 'label'> = {}): Exit {
    const name = actName(stage, act);
    return { label: `To ${name.charAt(0).toLowerCase()}${name.slice(1)}`, ...more };
}

/** Station Square's scene change: the stage and act in the z angle. Stage 0 goes nowhere. */
function stationSquareExit(e: SetEntry): Exit | undefined {
    const stage = (e.ang[2] >> 8) & 0xff;
    if (stage === 0) return undefined;
    return stagePlaceId(stage) === stagePlaceId(STAGE.stationSquare) ? toArea(stage, e.ang[2] & 0xf) : toStage(stage);
}

const EGG_CARRIER_ACTS = 6;
const TO_SKY_DECK = 0x100;
const TO_HOT_SHELTER = 0x200;
/* the inside's x angles name its acts from 0x30 */
const INSIDE_ACT_FIRST = 0x30;
/* the z angle's test of the ship's shape */
const TEST_MASK = 0xf0;
const TEST_SET = 0x10;
const TEST_CLEAR = 0x20;

function eggCarrierExit(e: SetEntry): Exit | undefined {
    const [to, , z] = e.ang;
    if (to === TO_SKY_DECK) return toStage(STAGE.skyDeck);
    if (to < 0 || to >= EGG_CARRIER_ACTS) return undefined;
    const test = z & TEST_MASK;
    const when = test === TEST_SET ? transformed(true) : test === TEST_CLEAR ? transformed(false) : undefined;
    return toArea(STAGE.eggCarrier, to, when ? { when } : {});
}

function eggCarrierInsideExit(e: SetEntry): Exit | undefined {
    const [to] = e.ang;
    if (to === TO_HOT_SHELTER) return toStage(STAGE.hotShelter);
    const act = to - INSIDE_ACT_FIRST;
    return act >= 0 && act < EGG_CARRIER_ACTS ? toArea(STAGE.eggCarrierInside, act) : undefined;
}

/* adv02/scene_change.c's enum scene_change_to, in order */
const MYSTIC_RUINS_EXITS: readonly Exit[] = [
    toStage(STAGE.redMountain, { context: OPENS_LATER }),
    toStage(STAGE.iceCap),
    toStage(STAGE.finalEgg, { shownTo: ['e-102'] }),
    toStage(STAGE.finalEgg, { shownTo: ['sonic', 'amy'], context: OPENS_LATER }),
    toArea(STAGE.mysticRuins, MR_JUNGLE, { shownTo: ['sonic', 'amy', 'e-102'], context: 'For E-102 it opens during the story.' }),
    toArea(STAGE.mysticRuins, MR_BASE, { shownTo: ['sonic', 'amy', 'e-102'], context: OPENS_LATER }),
    toStage(STAGE.lostWorld, { shownTo: ['sonic'], context: OPENS_LATER }),
    toStage(STAGE.lostWorld, { shownTo: ['knuckles'], context: OPENS_LATER }),
    toStage(STAGE.sandHill, { shownTo: ['sonic', 'tails'], context: "For Sonic it opens once Tails' story has been there." }),
];

/* truck.c's enum truck_track, by the whole part of scl.x */
const TRUCK_EXITS: readonly Exit[] = [
    toArea(STAGE.mysticRuins, MR_JUNGLE, { context: OPENS_LATER }),
    toStage(STAGE.mysticRuinsGarden),
    toArea(STAGE.mysticRuins, MR_STATION, { context: OPENS_LATER }),
];
/** truck_reset's clamp: below 0 the first track, past the last the last. */
const truckExit = (e: SetEntry): Exit | undefined => TRUCK_EXITS[Math.max(0, Math.min(TRUCK_EXITS.length - 1, Math.trunc(e.scl[0])))];

/* adv03/scene_change.c: its first way goes to act 1, its second to act 0 (past.h) */
const PAST_EXITS: readonly Exit[] = [toArea(STAGE.past, 1), toArea(STAGE.past, 0)];

type ExitOf = (e: SetEntry) => Exit | undefined;
const always = (exit: Exit): ExitOf => () => exit;

const STATION_SQUARE_STEPS: ReadonlyMap<number, ExitOf> = new Map<number, ExitOf>([
    [0x0c90c3e2 /* station_square_scene_change_init */, stationSquareExit],
    [0x0c904dec /* station_square_train_init */, always(toStage(STAGE.mysticRuins, { context: OPENS_LATER }))],
    [0x0c90aed0 /* hotel_elevator_init */, always(toStage(STAGE.stationSquareGarden))],
    [0x0c90af2a /* highway_elevator_init */, always(toStage(STAGE.speedHighway, { shownTo: ['sonic', 'tails'], context: OPENS_LATER }))],
]);
const EXIT_STEPS: ReadonlyMap<number, ReadonlyMap<number, ExitOf>> = new Map<number, ReadonlyMap<number, ExitOf>>([
    /* Station Square's three stage numbers */
    [26, STATION_SQUARE_STEPS],
    [27, STATION_SQUARE_STEPS],
    [28, STATION_SQUARE_STEPS],
    [
        STAGE.eggCarrier,
        new Map<number, ExitOf>([
            [0x0c923b80 /* egg_carrier_scene_change_step */, eggCarrierExit],
            [0x0c92a1e0 /* egg_carrier_outside_egg_lift_step */, always({ label: 'To the inside', context: OPENS_LATER })],
        ]),
    ],
    [
        STAGE.eggCarrierInside,
        new Map<number, ExitOf>([
            [0x0c921ae0 /* egg_carrier_inside_scene_change_step */, eggCarrierInsideExit],
            [0x0c92a920 /* egg_carrier_egg_warp_step */, always(toStage(STAGE.eggCarrierGarden))],
        ]),
    ],
    [
        STAGE.mysticRuins,
        new Map<number, ExitOf>([
            [0x0c910cc0 /* mystic_ruins_scene_change_step */, e => MYSTIC_RUINS_EXITS[e.ang[0]]],
            [0x0c90e1a4 /* train_start */, always(toStage(STAGE.stationSquare, { context: OPENS_LATER }))],
            [0x0c907a80 /* truck_step */, truckExit],
            [0x0c90f900 /* windy_entrance_step */, always(toStage(STAGE.windyValley, { context: OPENS_LATER }))],
            [0x0c90fc4e /* windy_cave_up_step */, always(toArea(STAGE.mysticRuins, MR_ISLAND))],
            [0x0c90fd8e /* windy_cave_down_step */, always(toArea(STAGE.mysticRuins, MR_STATION))],
        ]),
    ],
    [STAGE.past, new Map<number, ExitOf>([[0x0c9010c0 /* scene_change_step */, e => PAST_EXITS[e.ang[0]]]])],
]);

/** Every step an exit is known by, with a stage whose module holds it. */
export const EXIT_STEP_LIST: ReadonlyArray<{ readonly stage: number; readonly step: number }> = [...EXIT_STEPS].flatMap(([stage, steps]) => [...steps.keys()].map(step => ({ stage, step })));

/** Where a placed kind leads, if it's a way out of its field. */
export const exitOf = (stage: number, step: number, e: SetEntry): Exit | undefined => EXIT_STEPS.get(stage)?.get(step)?.(e);
