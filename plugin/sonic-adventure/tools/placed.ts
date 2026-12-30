import { append, guard } from '@mabelguide/sdk';
import type { Memory } from '../../dreamcast/memory.js';
import { collisionModel, collisionTriangles, modelOf, posedPoint, type Triangle, type Vec3 } from '../../dreamcast/ninja.js';
import { SA_STORY_CHARACTERS, storyStages } from '../progress.js';
import { landTableOf, readLand, SA_SURFACE, type LandPiece } from './lands.js';
import type { SetFiles } from './pins.js';
import { objectSteps, readSet, setFileName, setFilesOf, type SetEntry } from './sets.js';

/*
 * The ground an act places rather than holds in its land: objects whose task puts a copy of a
 * model in the collision world (world_add), where the player stands on it as on the land. Facts
 * from reshaped/sonic-adventure's modules, addresses from config/us/<module>/symbols.txt; what
 * each places and where is read from the disc.
 */

const UNIT: Vec3 = { x: 1, y: 1, z: 1 };
const LEVEL: Vec3 = { x: 0, y: 0, z: 0 };
/* an NJS_OBJECT's own position, past its flags and model */
const OBJECT_POS = 8;

/** A kind of object the player stands on, by its step in the act's object list. */
interface GroundKind {
    readonly stage: number;
    readonly step: number;
    /** the NJS_OBJECT whose model its task gives the collision world */
    readonly object: number;
    /** which of the entry's angles the copy takes: all three, its turn about y or its tilt alone,
     * or none */
    readonly turn: 'xyz' | 'y' | 'xz' | 'none';
}

const EMERALD_COAST = 1;
const WINDY_VALLEY = 2;
const TWINKLE_PARK = 3;
const SPEED_HIGHWAY = 4;
const RED_MOUNTAIN = 5;
const SKY_DECK = 6;
const LOST_WORLD = 7;
const ICE_CAP = 8;
const CASINOPOLIS = 9;
const FINAL_EGG = 10;
const HOT_SHELTER = 12;
const PERFECT_CHAOS = 19;
const STATION_SQUARE = 26;
const EGG_CARRIER_INSIDE = 32;
const MYSTIC_RUINS = 33;

export const SA_GROUND_KINDS: readonly GroundKind[] = [
    /* stg01/pier.c: O PIER, the boardwalk's sections, before the orca breaks them. Either kind of
     * section has the one deck. */
    { stage: EMERALD_COAST, step: 0x0c903240 /* beach_pier_init */, object: 0x0ca736c4 /* beach_pier_deck_object */, turn: 'y' },
    /* object/common.h's model_start_world: a copy of the kind's model where its entry puts it.
     * stg01's floats and rocks to hop across and its beach huts */
    { stage: EMERALD_COAST, step: 0x0c900840 /* beach_float_step */, object: 0x0ca24ea8 /* beach_float_object */, turn: 'xyz' },
    { stage: EMERALD_COAST, step: 0x0c90084a /* bungalow_step */, object: 0x0ca247b4 /* bungalow_object */, turn: 'xyz' },
    { stage: EMERALD_COAST, step: 0x0c900854 /* beach_rock_step */, object: 0x0ca7e154 /* beach_rock_object */, turn: 'xyz' },
    /* stg01/jump.c: O JUMP, a ramp */
    { stage: EMERALD_COAST, step: 0x0c9012e0 /* beach_jump_step */, object: 0x0ca83cdc /* beach_jump_object */, turn: 'xyz' },
    { stage: WINDY_VALLEY, step: 0x0c908a08 /* windy_bigfla_step */, object: 0x0c9c36d4 /* windy_bigfla_object */, turn: 'xyz' },
    { stage: WINDY_VALLEY, step: 0x0c9096b6 /* windy_stbrid_step */, object: 0x0c9da8fc /* windy_stbrid_object */, turn: 'xyz' },
    /* stg03/platforms.c and roof.c */
    { stage: TWINKLE_PARK, step: 0x0c904ab2 /* twinkle_float_step */, object: 0x0c9b812c /* twinkle_float_object */, turn: 'none' },
    { stage: TWINKLE_PARK, step: 0x0c904e4a /* twinkle_flyer_step */, object: 0x0c9a6cd8 /* twinkle_flyer_object */, turn: 'none' },
    { stage: TWINKLE_PARK, step: 0x0c9050e0 /* twinkle_foothold_step */, object: 0x0c9b2a40 /* twinkle_foothold_object */, turn: 'xyz' },
    { stage: TWINKLE_PARK, step: 0x0c906de2 /* roof_step */, object: 0x0c9b9e98 /* roof_object */, turn: 'xyz' },
    /* stg04/platform.c */
    { stage: SPEED_HIGHWAY, step: 0x0c909940 /* platform_sink_step */, object: 0x0ca434f4 /* platform_sink_object */, turn: 'y' },
    { stage: SPEED_HIGHWAY, step: 0x0c909c36 /* platform_step */, object: 0x0ca48880 /* platform_object */, turn: 'xyz' },
    { stage: SPEED_HIGHWAY, step: 0x0c909d76 /* platform_fly_step */, object: 0x0ca6b954 /* platform_fly_object */, turn: 'y' },
    /* stg05/propeller.c's and raft.c's world objects */
    { stage: RED_MOUNTAIN, step: 0x0c90d8c0 /* mountain_propeller_step */, object: 0x0ca6f364 /* mountain_propeller_world_object */, turn: 'y' },
    { stage: RED_MOUNTAIN, step: 0x0c9058ec /* raft_step */, object: 0x0ca4f970 /* raft_object */, turn: 'xz' },
    /* stg06/connect_0.c, talap_0.c, talap_1.c, edge_1.c and cyl_0.c to cyl_2.c: Sky Deck's walkways,
     * decks and towers, before they're shot down */
    { stage: SKY_DECK, step: 0x0c912e80 /* connect_0_start */, object: 0x0ca78ddc /* connect_0_world_object */, turn: 'y' },
    { stage: SKY_DECK, step: 0x0c914dc0 /* talap_0_start */, object: 0x0ca78b94 /* talap_0_world_object */, turn: 'y' },
    { stage: SKY_DECK, step: 0x0c9159e0 /* talap_1_start */, object: 0x0ca7894c /* talap_1_world_object */, turn: 'y' },
    { stage: SKY_DECK, step: 0x0c916bc0 /* edge_1_start */, object: 0x0ca78704 /* edge_1_world_object */, turn: 'y' },
    { stage: SKY_DECK, step: 0x0c917a40 /* cyl_0_start */, object: 0x0ca19084 /* cyl_0_object */, turn: 'y' },
    { stage: SKY_DECK, step: 0x0c918a60 /* cyl_1_start */, object: 0x0ca1b614 /* cyl_1_object */, turn: 'y' },
    { stage: SKY_DECK, step: 0x0c919a80 /* cyl_2_start */, object: 0x0ca1c1ec /* cyl_2_object */, turn: 'y' },
    /* stg06/sky_deck.c's sky_deck_model_world: its rest platforms, bases and branches, each the world
     * column of its row of sky_deck_models (0x0cad85fc) */
    { stage: SKY_DECK, step: 0x0c901f50 /* edge_0_step */, object: 0x0ca79be4 /* row 4 */, turn: 'xyz' },
    { stage: SKY_DECK, step: 0x0c901f56 /* branch_l_step */, object: 0x0ca797b8 /* row 5 */, turn: 'xyz' },
    { stage: SKY_DECK, step: 0x0c901f5c /* branch_s_step */, object: 0x0ca792d0 /* row 6 */, turn: 'xyz' },
    { stage: SKY_DECK, step: 0x0c901fc6 /* base_l_step */, object: 0x0ca1edc0 /* row 18 */, turn: 'xyz' },
    { stage: SKY_DECK, step: 0x0c901fcc /* rest_6_step */, object: 0x0ca77dc8 /* row 22 */, turn: 'xyz' },
    { stage: SKY_DECK, step: 0x0c901fd2 /* rest_45_step */, object: 0x0ca77808 /* row 23 */, turn: 'xyz' },
    { stage: SKY_DECK, step: 0x0c902038 /* rest_9_step */, object: 0x0ca782a8 /* row 48 */, turn: 'xyz' },
    { stage: SKY_DECK, step: 0x0c901fe4 /* block_2_step */, object: 0x0ca31d70 /* row 26 */, turn: 'xyz' },
    /* a hood over the machinery beside Sonic's run, solid all round: its top is the ground there */
    { stage: SKY_DECK, step: 0x0c901ffc /* cover_step */, object: 0x0ca358c4 /* row 30 */, turn: 'xyz' },
    /* not block_5_step (row 29), of Tails' file alone: a solid block filling the trench the others
     * run through, over ground every character's act has. Drawn, it would shade the trench as high */
    /* stg06/rane.c: the second act's deck, in sections, before some drop away; each stands unturned */
    { stage: SKY_DECK, step: 0x0c90c952 /* rane_a_step */, object: 0x0ca7a1b0 /* rane_a_world_object */, turn: 'none' },
    { stage: SKY_DECK, step: 0x0c90c9a4 /* rane_b_step */, object: 0x0ca31084 /* rane_b_object */, turn: 'none' },
    { stage: SKY_DECK, step: 0x0c90ca20 /* rane_c_step */, object: 0x0ca7a8d0 /* rane_c_world_object */, turn: 'none' },
    { stage: SKY_DECK, step: 0x0c90ca72 /* rane_d_step */, object: 0x0ca7b0e4 /* rane_d_world_object */, turn: 'none' },
    { stage: SKY_DECK, step: 0x0c90cac4 /* rane_e_step */, object: 0x0ca7b75c /* rane_e_world_object */, turn: 'none' },
    { stage: SKY_DECK, step: 0x0c90cb48 /* rane_f_step */, object: 0x0ca7bf10 /* rane_f_world_object */, turn: 'none' },
    { stage: SKY_DECK, step: 0x0c90cb9a /* ana_a_step */, object: 0x0ca7c630 /* ana_a_world_object */, turn: 'none' },
    { stage: SKY_DECK, step: 0x0c90cbec /* ana_b_step */, object: 0x0ca37c38 /* ana_b_object */, turn: 'none' },
    /* b_chaos7/road.c: O ROAD 1 to 4, the roads above the sea (O ROAD 0 has no ground) */
    { stage: PERFECT_CHAOS, step: 0x0c91c970 /* chaos7_road_1_step */, object: 0x0c990728 /* road_1_ground_object */, turn: 'xyz' },
    { stage: PERFECT_CHAOS, step: 0x0c91c97a /* chaos7_road_2_step */, object: 0x0c991554 /* road_2_ground_object */, turn: 'xyz' },
    { stage: PERFECT_CHAOS, step: 0x0c91c984 /* chaos7_road_3_step */, object: 0x0c9921d4 /* road_3_ground_object */, turn: 'xyz' },
    { stage: PERFECT_CHAOS, step: 0x0c91c98e /* chaos7_road_4_step */, object: 0x0c9928cc /* road_4_ground_object */, turn: 'xyz' },
    /* stg10/floating_island.c: O Ukishima, an island that sways, about where it's placed */
    { stage: FINAL_EGG, step: 0x0c910640 /* floating_island_step */, object: 0x0cad8000 /* floating_island_world_object */, turn: 'y' },
    /* stg12/floating_island.c, turntable.c, handle_lift.c and box_hole.c: islands that bob, the big
     * turntable, the lifts at the height they start from, and the floor round the box switches */
    { stage: HOT_SHELTER, step: 0x0c910a20 /* floating_island_step */, object: 0x0ca0b224 /* floating_island_world_object */, turn: 'none' },
    { stage: HOT_SHELTER, step: 0x0c907640 /* turntable_step */, object: 0x0ca24a50 /* turntable_object */, turn: 'none' },
    { stage: HOT_SHELTER, step: 0x0c9131a0 /* handle_lift_step */, object: 0x0ca5af90 /* handle_lift_world_object */, turn: 'y' },
    { stage: HOT_SHELTER, step: 0x0c908480 /* box_hole_step */, object: 0x0ca6e47c /* box_hole_world_object */, turn: 'y' },
    /* stg12/gear_1.c, gear_4.c and gear_6.c: the gears on edge that carry the player over a gap,
     * as they stand before they turn (gear_5.c's is stretched: SA_GEAR_5; no file places 2 or 3) */
    { stage: HOT_SHELTER, step: 0x0c9035e0 /* gear_1_step */, object: 0x0ca59674 /* gear_1_world_object */, turn: 'none' },
    { stage: HOT_SHELTER, step: 0x0c9040e0 /* gear_4_step */, object: 0x0ca55e04 /* gear_4_world_object */, turn: 'none' },
    { stage: HOT_SHELTER, step: 0x0c904840 /* gear_6_step */, object: 0x0ca56a20 /* gear_6_world_object */, turn: 'none' },
    /* stg07/rraf.c: the wheels over the drop, each the way across, before they turn; damage_box.c's
     * UkiUki, the stones to hop over the water; footholds.c's steps up the snake's chamber, the last a
     * piece of wall on top of one */
    { stage: LOST_WORLD, step: 0x0c9035c0 /* rraf_step */, object: 0x0ca2af1c /* rraf_world_object */, turn: 'xz' },
    { stage: LOST_WORLD, step: 0x0c908410 /* ukiuki_step */, object: 0x0ca4d9c4 /* ukiuki_object */, turn: 'xyz' },
    { stage: LOST_WORLD, step: 0x0c9001c4 /* ruin_foothold_1_step */, object: 0x0ca2bb88 /* ruin_foothold_1_object */, turn: 'xyz' },
    { stage: LOST_WORLD, step: 0x0c9001c8 /* ruin_foothold_2_step */, object: 0x0ca2c218 /* ruin_foothold_2_object */, turn: 'xyz' },
    { stage: LOST_WORLD, step: 0x0c9001cc /* ruin_foothold_3_step */, object: 0x0ca2c8b4 /* ruin_foothold_3_object */, turn: 'xyz' },
    { stage: LOST_WORLD, step: 0x0c9001d0 /* ruin_foothold_wall_1_step */, object: 0x0ca2cf24 /* ruin_foothold_wall_1_object */, turn: 'xyz' },
    /* stg09/gear.c and gold.c: the gears up Knuckles' shaft, and the heap of gold, full: as Knuckles
     * finds it (gold_heap_run lowers Sonic's by the rings he has yet to pay in) */
    { stage: CASINOPOLIS, step: 0x0c90b000 /* gear_step */, object: 0x0ca7338c /* gear_object */, turn: 'y' },
    { stage: CASINOPOLIS, step: 0x0c9130a0 /* gold_heap_step */, object: 0x0ca91c40 /* gold_heap_object */, turn: 'y' },
    /* adv00/twinkle_elevator.c: at the top, where it waits */
    { stage: STATION_SQUARE, step: 0x0c901c60 /* twinkle_elevator_init */, object: 0x0ca6c3fc /* twinkle_elevator_object */, turn: 'xyz' },
    /* b_chaos7/building.c: O GRAY BLD, O BROWN BLD and O RED BLD, before Chaos blows them apart */
    { stage: PERFECT_CHAOS, step: 0x0c91bd9c /* chaos7_gray_building_step */, object: 0x0c99c57c /* gray_building_object */, turn: 'y' },
    { stage: PERFECT_CHAOS, step: 0x0c91bda6 /* chaos7_brown_building_step */, object: 0x0c9a0acc /* brown_building_object */, turn: 'y' },
    { stage: PERFECT_CHAOS, step: 0x0c91be00 /* chaos7_red_building_step */, object: 0x0c9a4cf4 /* red_building_object */, turn: 'y' },
];

/** One model a task puts in the collision world, and how it poses it. */
type Piece = {
    readonly pos: Vec3;
    readonly ang: Vec3;
    /** 1 on each axis when it isn't given */
    readonly scl?: Vec3;
} & (
    | {
          /** the model alone */
          readonly model: number;
      }
    | {
          /** an object, with its children */
          readonly object: number;
      }
);
/** A kind whose task does more than stand an object on its entry: it picks the model, stretches
 * it, or puts it where the code says. */
export interface PlacedPieces {
    readonly stage: number;
    readonly step: number;
    /** `land` reads the act's own land, for an object that is ground only level with it */
    pieces(mem: Memory, entry: SetEntry, act: number, land: () => readonly LandPiece[]): readonly Piece[];
}

const vec3 = ([x, y, z]: readonly [number, number, number]): Vec3 => ({ x, y, z });
const about = (y: number): Vec3 => ({ x: 0, y, z: 0 });
const pointAt = (mem: Memory, at: number): Vec3 => ({ x: mem.f32(at), y: mem.f32(at + 4), z: mem.f32(at + 8) });

/** stg10/conveyor_belt.c: O CONV_BELT's top, as long as its scl.z says, held to SCALE_MIN and
 * SCALE_MAX. */
export const SA_CONVEYOR = { step: 0x0c902520 /* conveyor_belt_step */, top: 0x0ca8bbec /* conveyor_belt_top_object */, shortest: 0.5, longest: 2 } as const;
/** stg10/elevator1.c: O Elevator1 ignores its entry. Its car waits up the shaft, turned half
 * about, at a place for each act that elevator1_step's own constants hold, a point each. Its model stands off by its world object's pos. */
export const SA_EGG_ELEVATOR = { step: 0x0c911420 /* elevator1_step */, car: 0x0cae1ec4 /* elevator1_world_object */, pos: 8, tops: 0x0c911578, turn: 0x8000 } as const;
/** stg10/elevator2.c: O Elevator2's floor, before it goes down, faces FACING. */
export const SA_EGG_LIFT = { step: 0x0c911ce0 /* elevator2_step */, floor: 0x0cae7168 /* elevator2_world_object */, facing: -35899 } as const;
/** stg10/spin_tube_big.c, _medium.c and _small.c: the lining the player runs in. */
export const SA_SPIN_TUBES: ReadonlyArray<readonly [step: number, lining: number]> = [
    [0x0c9055a0 /* spin_tube_big_step */, 0x0caa8830 /* spin_tube_big_lining_model */],
    [0x0c905980 /* spin_tube_medium_step */, 0x0caa9150 /* spin_tube_medium_lining_model */],
    [0x0c905d60 /* spin_tube_small_step */, 0x0caa98ac /* spin_tube_small_lining_model */],
];
/** stg12/hiyoko_floor.c: O HIYOKOYUKA, a floor before it's broken: the first or the second object
 * by whether scl.x, whole and unsigned, is even. */
export const SA_BREAK_FLOOR = { step: 0x0c90d0e0 /* hiyoko_floor_start */, objects: [0x0ca275c8 /* hiyoko_floor_0_object */, 0x0ca268dc /* hiyoko_floor_1_object */] } as const;
/** stg12/gear_5.c: gear_4's world object, wider and higher by its SCALE, level. */
export const SA_GEAR_5 = { step: 0x0c904480 /* gear_5_step */, gear: 0x0ca55e04 /* gear_4_world_object */, scl: { x: 1.5, y: 1.5, z: 1 } } as const;
/** stg12/banji.c: the platform alone (its object's children stay out), tipped about z. */
export const SA_BANJI = { step: 0x0c905340 /* banji_step */, platform: 0x0ca62c68 /* banji_platform_object */ } as const;
/** stg12/elevator.c: the car at the top of its act's shaft (shelter_elevator_shafts: a top and a
 * bottom each), level, wherever its entry says. */
export const SA_SHELTER_ELEVATOR = {
    step: 0x0c901ee0 /* shelter_elevator_step */,
    car: 0x0ca551e8 /* shelter_elevator_world_object */,
    shafts: 0x0ca8a9c8 /* shelter_elevator_shafts */,
    shaftBytes: 24,
} as const;
/** stg12/bridge.c: O BRIDGE at its first stop: a hub, an arm over it, and a walkway out along
 * the arm by REACH_FIRST, where the code's constants say (its x is 0). */
export const SA_SHELTER_BRIDGE = {
    step: 0x0c902400 /* shelter_bridge_step */,
    y: 0x0c9028d4,
    z: 0x0c9028d8,
    reach: 0x0c9028dc,
    walkway: 0x0ca2f074 /* shelter_bridge_object */,
    arm: 0x0ca54db0 /* shelter_bridge_arm_object */,
    hub: 0x0ca54af8 /* shelter_bridge_hub_object */,
} as const;

/* stg05/rubble.c: the rocks a rubble entry picks from by its scl.z (the first when it names none), and
 * what the task adds to the entry's own scale */
export const SA_RUBBLE = [0x0ca5ee74, 0x0ca5f0dc, 0x0ca5f350, 0x0ca5f574, 0x0ca5f77c, 0x0ca5f93c] as const;
const RUBBLE_BASE_SCALE = 0.2;
const rubbleOf = (e: SetEntry): number => SA_RUBBLE[Math.trunc(e.scl[2])] ?? SA_RUBBLE[0];
/* stg05/scaffold.c: a scaffold's size over its entry's scale */
const SCAFFOLD_BASE_SCALE = 1;
/* stg05/rock_pillar.c's PILLAR_SCALE */
const PILLAR_SCALE = 0.1;
const alike = (s: number): Vec3 => ({ x: s, y: s, z: s });

/* An object with its children, turned as its entry is */
const turned = (object: number, e: SetEntry, scl: Vec3 = UNIT): Piece => ({ object, pos: vec3(e.pos), ang: vec3(e.ang), scl });
/* object/bridge.c: a rope bridge's own model, level but for its turn, as it hangs before anyone treads on it */
const ropeBridge = (stage: number, step: number, model: number): PlacedPieces => ({ stage, step, pieces: (_, e) => [{ model, pos: vec3(e.pos), ang: about(e.ang[1]) }] });
/* stg08/act_joins.c: posed by its object's own `pos` on the disc, the entry's ignored */
const joinPiece = (mem: Memory, object: number): Piece => ({ object, pos: pointAt(mem, object + OBJECT_POS), ang: LEVEL });
const actJoin = (step: number, object: number): PlacedPieces => ({ stage: ICE_CAP, step, pieces: mem => [joinPiece(mem, object)] });
/* The two joins' objects, icecap.c also making the first by code in the act it leads into */
const ICE_CAP_JOIN_1 = 0x0ca9ef08; /* icecap_act12_join_object */
const ICE_CAP_JOIN_2 = 0x0ca9aa04; /* icecap_act23_join_object */
/** The act Ice Cap's first join leads into, whose set files don't place it. */
export const SA_ICE_CAP_JOINED = { stage: ICE_CAP, act: 1, object: ICE_CAP_JOIN_1 } as const;

/** stg03/pit.c: a trapdoor, its top above its entry and its reach, both by its collision shape. */
export const SA_PIT = { step: 0x0c906600 /* pit_step */, object: 0x0c9b0818 /* pit_object */, top: 2, reach: 60 } as const;
const LEVEL_WITHIN = 0.5;
/* Whether a trapdoor is the floor itself, level with a corner of the land beside it. Most lie below
 * Amy's corridor and past its walls, to drop who falls through its holes: drawn, they'd widen it. */
function isFloor(e: SetEntry, land: readonly LandPiece[]): boolean {
    const [x, y, z] = e.pos;
    return land.some(p => p.triangles.some(t => t.some(v => Math.abs(v.y - (y + SA_PIT.top)) < LEVEL_WITHIN && Math.hypot(v.x - x, v.z - z) < SA_PIT.reach)));
}

/** adv0130/bridge.c: the bridge while it's down, where its own object stands, whatever its entry says. */
export const SA_CARRIER_BRIDGE = { step: 0x0c922780 /* egg_carrier_bridge_step */, object: 0x0c9eefcc /* bridge_solid_object */ } as const;
/** adv00/elevators.c and elevator_box.c: a car's floor, its object without the doors. The way out's
 * (O ELEBOX OUT) is left out: its doors stay shut. */
export const SA_CITY_ELEVATORS: ReadonlyArray<readonly [step: number, floor: number]> = [
    [0x0c9022d0 /* elevator_box_in_init */, 0x0ca6d950 /* highway_elevator_object */],
    [0x0c90af2a /* highway_elevator_init */, 0x0ca6d950 /* highway_elevator_object */],
    [0x0c90aed0 /* hotel_elevator_init */, 0x0ca88a34 /* elevator_object */],
    [0x0c90ae60 /* lookout_elevator_init */, 0x0ca88a34 /* elevator_object */],
];

/* stg08's snow mounds, at the entry's own scale */
const snowMount = (step: number, object: number): PlacedPieces => ({ stage: ICE_CAP, step, pieces: (_, e) => [turned(object, e, vec3(e.scl))] });

export const SA_PLACED_PIECES: readonly PlacedPieces[] = [
    { stage: TWINKLE_PARK, step: SA_PIT.step, pieces: (_, e, _act, land) => (isFloor(e, land()) ? [{ object: SA_PIT.object, pos: vec3(e.pos), ang: about(e.ang[1]) }] : []) },
    /* stg05/rubble.c, scaffold.c, and rock_pillar.c's pillar where it lies once toppled */
    { stage: RED_MOUNTAIN, step: 0x0c90fb40 /* rubble_step */, pieces: (_, e) => [turned(rubbleOf(e), e, { x: e.scl[0] + RUBBLE_BASE_SCALE, y: e.scl[1] + RUBBLE_BASE_SCALE, z: e.scl[0] + RUBBLE_BASE_SCALE })] },
    { stage: RED_MOUNTAIN, step: 0x0c90fefa /* rubble_b_step */, pieces: (_, e) => [turned(rubbleOf(e), e, alike(e.scl[1] + RUBBLE_BASE_SCALE))] },
    {
        stage: RED_MOUNTAIN,
        step: 0x0c90f500 /* scaffold_step */,
        pieces: (mem, e) => [
            {
                model: modelOf(mem, 0x0ca82900 /* scaffold_object */),
                pos: vec3(e.pos),
                ang: about(e.ang[1]),
                scl: { x: e.scl[0] + SCAFFOLD_BASE_SCALE, y: e.scl[1] + SCAFFOLD_BASE_SCALE, z: e.scl[2] + SCAFFOLD_BASE_SCALE },
            },
        ],
    },
    { stage: RED_MOUNTAIN, step: 0x0c910720 /* rock_pillar_step */, pieces: (_, e) => [turned(0x0ca3fb58 /* rock_pillar_world_object */, e, alike(PILLAR_SCALE))] },
    ropeBridge(WINDY_VALLEY, 0x0c908e20 /* windy_rope_bridge_step */, 0x0c9c5cbc /* windy_rope_bridge_model */),
    ropeBridge(WINDY_VALLEY, 0x0c90926a /* windy_sai_bridge_step */, 0x0c9c5cbc /* windy_rope_bridge_model */),
    ropeBridge(RED_MOUNTAIN, 0x0c90f4a0 /* mountain_bridge_1_step */, 0x0ca7eda8 /* mountain_bridge_1_model */),
    ropeBridge(RED_MOUNTAIN, 0x0c90f4ac /* mountain_bridge_2_step */, 0x0ca7fcfc /* mountain_bridge_2_model */),
    ropeBridge(WINDY_VALLEY, 0x0c908e66 /* windy_falling_bridge_2_step */, 0x0c9c73a8 /* windy_rope_bridge_2_model */),
    ropeBridge(ICE_CAP, 0x0c905a08 /* icecap_bridge_step */, 0x0ca536b4 /* icecap_bridge_1_model */),
    actJoin(0x0c90d6e0 /* icecap_act23_join_step */, ICE_CAP_JOIN_2),
    actJoin(0x0c90d8fa /* icecap_act12_join_step */, ICE_CAP_JOIN_1),
    snowMount(0x0c90d4f2 /* snow_mount_a_step */, 0x0ca63dd4 /* snow_mount_a_object */),
    snowMount(0x0c90d4f6 /* snow_mount_b_step */, 0x0ca64924 /* snow_mount_b_object */),
    snowMount(0x0c90d4fa /* snow_mount_c_step */, 0x0ca654f0 /* snow_mount_c_object */),
    snowMount(0x0c90d4fe /* snow_mount_d_step */, 0x0ca6604c /* snow_mount_d_object */),
    {
        stage: FINAL_EGG,
        step: SA_CONVEYOR.step,
        pieces: (mem, e) => [
            {
                model: modelOf(mem, SA_CONVEYOR.top),
                pos: vec3(e.pos),
                ang: about(e.ang[1]),
                scl: { x: 1, y: 1, z: Math.min(SA_CONVEYOR.longest, Math.max(SA_CONVEYOR.shortest, e.scl[2])) },
            },
        ],
    },
    {
        stage: FINAL_EGG,
        step: SA_EGG_ELEVATOR.step,
        pieces: (mem, _, act) => {
            const top = pointAt(mem, SA_EGG_ELEVATOR.tops + act * 12);
            const off = pointAt(mem, SA_EGG_ELEVATOR.car + SA_EGG_ELEVATOR.pos);
            return [{ model: modelOf(mem, SA_EGG_ELEVATOR.car), pos: { x: top.x + off.x, y: top.y + off.y, z: top.z + off.z }, ang: about(SA_EGG_ELEVATOR.turn) }];
        },
    },
    { stage: FINAL_EGG, step: SA_EGG_LIFT.step, pieces: (mem, e) => [{ model: modelOf(mem, SA_EGG_LIFT.floor), pos: vec3(e.pos), ang: about(SA_EGG_LIFT.facing) }] },
    ...SA_SPIN_TUBES.map(([step, lining]): PlacedPieces => ({ stage: FINAL_EGG, step, pieces: (_, e) => [{ model: lining, pos: vec3(e.pos), ang: vec3(e.ang) }] })),
    {
        stage: HOT_SHELTER,
        step: SA_BREAK_FLOOR.step,
        pieces: (mem, e) => [{ model: modelOf(mem, SA_BREAK_FLOOR.objects[Math.trunc(Math.abs(e.scl[0])) % 2 === 0 ? 0 : 1]), pos: vec3(e.pos), ang: LEVEL }],
    },
    { stage: HOT_SHELTER, step: SA_GEAR_5.step, pieces: (mem, e) => [{ model: modelOf(mem, SA_GEAR_5.gear), pos: vec3(e.pos), ang: LEVEL, scl: SA_GEAR_5.scl }] },
    { stage: HOT_SHELTER, step: SA_BANJI.step, pieces: (mem, e) => [{ model: modelOf(mem, SA_BANJI.platform), pos: vec3(e.pos), ang: { x: 0, y: 0, z: e.ang[2] } }] },
    {
        stage: HOT_SHELTER,
        step: SA_SHELTER_ELEVATOR.step,
        pieces: (mem, _, act) => [
            { model: modelOf(mem, SA_SHELTER_ELEVATOR.car), pos: pointAt(mem, SA_SHELTER_ELEVATOR.shafts + act * SA_SHELTER_ELEVATOR.shaftBytes), ang: LEVEL },
        ],
    },
    {
        stage: HOT_SHELTER,
        step: SA_SHELTER_BRIDGE.step,
        pieces: (mem, e) => {
            const pos = { x: 0, y: mem.f32(SA_SHELTER_BRIDGE.y), z: mem.f32(SA_SHELTER_BRIDGE.z) };
            const ang = about(e.ang[1]);
            const out = posedPoint({ pos, ang, scl: UNIT }, { x: 0, y: 0, z: mem.f32(SA_SHELTER_BRIDGE.reach) });
            return [
                { model: modelOf(mem, SA_SHELTER_BRIDGE.walkway), pos: out, ang },
                { model: modelOf(mem, SA_SHELTER_BRIDGE.arm), pos, ang },
                { model: modelOf(mem, SA_SHELTER_BRIDGE.hub), pos, ang },
            ];
        },
    },
    { stage: EGG_CARRIER_INSIDE, step: SA_CARRIER_BRIDGE.step, pieces: mem => [{ model: modelOf(mem, SA_CARRIER_BRIDGE.object), pos: pointAt(mem, SA_CARRIER_BRIDGE.object + OBJECT_POS), ang: LEVEL }] },
    ...SA_CITY_ELEVATORS.map(([step, floor]): PlacedPieces => ({ stage: STATION_SQUARE, step, pieces: (mem, e) => [{ model: modelOf(mem, floor), pos: vec3(e.pos), ang: about(e.ang[1]) }] })),
];

/** Ground a field's code makes in an act whatever its set files say (adv02/mystic_ruins.c), level,
 * where the code's own constants on the disc put it: a point, plus each object's own pos where the
 * task adds it. */
export const SA_FIELD_GROUND: ReadonlyArray<{ readonly stage: number; readonly act: number; readonly at: number; readonly objects: readonly number[]; readonly ownPos: boolean }> = [
    /* island_land.c: the way over to Ice Cap */
    { stage: MYSTIC_RUINS, act: 1, at: 0x0c90bdb0, objects: [0x0cae7bc0 /* island_land_world_1_object */, 0x0cae7f8c /* island_land_world_2_object */], ownPos: true },
    /* pyramid.c: the pyramid in the jungle, before it rises */
    { stage: MYSTIC_RUINS, act: 2, at: 0x0c903db4, objects: [0x0caa6974 /* pyramid_object */], ownPos: false },
];

/* stg01/bridge.c: Emerald Coast's first act has one floating bridge, which its code makes
 * (orca_control_start) rather than a set file: an end, planks, and an end, along x. Where it
 * lies and its lengths are read from the code's own constants on the disc: the first end's x and z
 * (beach_bridge_create), and, from the first end's middle, how far the last end's is and the
 * first plank's, and from one plank to the next (beach_bridge_init). */
export const SA_BRIDGE = {
    stage: EMERALD_COAST,
    act: 0,
    x: 0x0c908a4c,
    z: 0x0c908a50,
    length: 0x0c908a68,
    firstPlank: 0x0c908a70,
    plankStep: 0x0c908a74,
    end: 0x0ca2c0ec /* beach_bridge_end_world_object */,
    plank: 0x0ca2c1dc /* beach_bridge_plank_world_object */,
} as const;
/* The bridge floats, so its pieces' heights come from the calm sea's, by the decomp's constants
 * (not read from the disc): an end rides at sea.h's SEA_LEVEL, a plank that far above the bridge's
 * own y (-1) and PLANK_RISE (9.5). */
const SEA_LEVEL = -1.5;
const PLANK_Y = SEA_LEVEL - 1 + 9.5;
/** More planks than the bridge has: constants read from the wrong place. */
const MAX_PLANKS = 1000;

const posed = (mem: Memory, object: number, pos: Vec3, ang: Vec3): Triangle[] => collisionTriangles(mem, object, new Set(), { pos, ang, scl: UNIT });

function actLand(mem: Memory, stage: number, act: number): LandPiece[] {
    const table = landTableOf(mem, stage, act);
    guard(table !== undefined, `stage ${stage} act ${act} has no land`);
    return readLand(mem, table);
}

function pieceTriangles(mem: Memory, piece: Piece): Triangle[] {
    const pose = { pos: piece.pos, ang: piece.ang, scl: piece.scl ?? UNIT };
    return 'object' in piece ? collisionTriangles(mem, piece.object, new Set(), pose) : collisionModel(mem, piece.model, pose);
}

function turnOf({ turn }: GroundKind, [x, y, z]: SetEntry['ang']): Vec3 {
    switch (turn) {
        case 'xyz':
            return { x, y, z };
        case 'y':
            return { x: 0, y, z: 0 };
        case 'xz':
            return { x, y: 0, z };
        case 'none':
            return LEVEL;
    }
}

/** The floating bridge's pieces at rest. */
function bridgeTriangles(mem: Memory): Triangle[] {
    const [x, z, length, firstPlank, step] = [SA_BRIDGE.x, SA_BRIDGE.z, SA_BRIDGE.length, SA_BRIDGE.firstPlank, SA_BRIDGE.plankStep].map(a => mem.f32(a));
    if (x === undefined || z === undefined || length === undefined || firstPlank === undefined || step === undefined) throw new Error("the bridge's constants are missing");
    /* the last plank is as far from the last end as the first is from the first */
    const planks = (length - 2 * firstPlank) / step + 1;
    if (!Number.isInteger(planks) || planks < 1 || planks > MAX_PLANKS) throw new Error(`a bridge of ${planks} planks: its constants aren't where they should be`);
    const piece = (object: number, along: number, y: number) => posed(mem, object, { x: x + along, y, z }, LEVEL);
    return [
        ...piece(SA_BRIDGE.end, 0, SEA_LEVEL),
        ...Array.from({ length: planks }, (_, i) => piece(SA_BRIDGE.plank, firstPlank + i * step, PLANK_Y)).flat(),
        ...piece(SA_BRIDGE.end, length, SEA_LEVEL),
    ];
}

/* the stages someone's story plays, and Sonic's */
const STORY_STAGES = new Set(SA_STORY_CHARACTERS.flatMap(storyStages));
const SONIC_STAGES = new Set(storyStages('sonic'));

/** The set files the game plays an act with, each once. Sonic's is left out of a stage others play
 * and he doesn't (Hot Shelter): a leftover, its objects not where the act's are. */
function playedFiles(stage: number, act: number, files: SetFiles): Set<string> {
    const leftover = STORY_STAGES.has(stage) && !SONIC_STAGES.has(stage) ? setFileName(stage, act, 'S') : undefined;
    return new Set(setFilesOf(stage, act, p => files.has(p)).filter(f => f !== undefined).filter(f => f !== leftover));
}

/** The ground an act's objects add to its land, each placed as its task poses it at rest. An
 * object several characters' files place is there once. A last-story file (lastStoryFileOf) isn't read:
 * it places none of this ground that the characters' files don't (tools/disc.test.ts checks). */
export function placedGround(mem: Memory, stage: number, act: number, files: SetFiles): LandPiece[] {
    const triangles: Triangle[] = [];
    const kinds = new Map(SA_GROUND_KINDS.filter(k => k.stage === stage).map(k => [k.step, k]));
    const odd = new Map(SA_PLACED_PIECES.filter(k => k.stage === stage).map(k => [k.step, k]));
    const names = kinds.size + odd.size ? playedFiles(stage, act, files) : new Set<string>();
    const steps = names.size ? objectSteps(mem, stage, act) : [];
    const placed = new Set<string>();
    let own: readonly LandPiece[] | undefined;
    const land = () => (own ??= actLand(mem, stage, act));
    for (const name of names) {
        for (const e of readSet(files.read(name))) {
            const step = steps[e.kind] ?? 0;
            const [kind, pieces] = [kinds.get(step), odd.get(step)];
            /* a scale counts only where it shapes the ground */
            const key = JSON.stringify([e.kind, e.pos, e.ang, pieces && e.scl]);
            if ((!kind && !pieces) || placed.has(key)) continue;
            placed.add(key);
            if (kind) append(triangles, posed(mem, kind.object, vec3(e.pos), turnOf(kind, e.ang)));
            for (const piece of pieces?.pieces(mem, e, act, land) ?? []) append(triangles, pieceTriangles(mem, piece));
        }
    }
    if (stage === SA_BRIDGE.stage && act === SA_BRIDGE.act) append(triangles, bridgeTriangles(mem));
    for (const made of SA_FIELD_GROUND.filter(g => g.stage === stage && g.act === act)) {
        const at = pointAt(mem, made.at);
        for (const object of made.objects) {
            const own = made.ownPos ? pointAt(mem, object + OBJECT_POS) : LEVEL;
            append(triangles, pieceTriangles(mem, { model: modelOf(mem, object), pos: { x: at.x + own.x, y: at.y + own.y, z: at.z + own.z }, ang: LEVEL }));
        }
    }
    if (stage === SA_ICE_CAP_JOINED.stage && act === SA_ICE_CAP_JOINED.act) append(triangles, pieceTriangles(mem, joinPiece(mem, SA_ICE_CAP_JOINED.object)));
    return triangles.length ? [{ flags: SA_SURFACE.solid | SA_SURFACE.drawn, triangles }] : [];
}
