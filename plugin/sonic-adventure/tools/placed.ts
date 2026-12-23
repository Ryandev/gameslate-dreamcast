import { append } from '@gameslate/sdk';
import type { Memory } from '../../dreamcast/memory.js';
import { collisionTriangles, type Triangle, type Vec3 } from '../../dreamcast/ninja.js';
import { SA_SURFACE, type LandPiece } from './lands.js';
import type { SetFiles } from './pins.js';
import { objectSteps, readSet, setFilesOf, type SetEntry } from './sets.js';

/*
 * The ground an act places rather than holds in its land: objects whose task puts a copy of a
 * model in the collision world (world_add), where the player stands on it as on the land. Facts
 * from reshaped/sonic-adventure's modules, addresses from config/us/<module>/symbols.txt; what
 * each places and where is read from the disc.
 */

/** A kind of object the player stands on, by its step in the act's object list. */
interface GroundKind {
    readonly stage: number;
    readonly step: number;
    /** the NJS_OBJECT whose model its task gives the collision world */
    readonly object: number;
    /** which of the entry's angles the copy takes: all three, only its turn about y, or none */
    readonly turn: 'xyz' | 'y' | 'none';
}

const EMERALD_COAST = 1;
const SKY_DECK = 6;
const PERFECT_CHAOS = 19;

export const SA_GROUND_KINDS: readonly GroundKind[] = [
    /* stg01/pier.c: O PIER, the boardwalk's sections, before the orca breaks them. Either kind of
     * section has the one deck. */
    { stage: EMERALD_COAST, step: 0x0c903240 /* beach_pier_init */, object: 0x0ca736c4 /* beach_pier_deck_object */, turn: 'y' },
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
    /* not cover_step or block_5_step (Tails' file), which stand high over the sections below: drawn,
     * they would hide the deck under them */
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
    /* b_chaos7/building.c: O GRAY BLD, O BROWN BLD and O RED BLD, before Chaos blows them apart */
    { stage: PERFECT_CHAOS, step: 0x0c91bd9c /* chaos7_gray_building_step */, object: 0x0c99c57c /* gray_building_object */, turn: 'y' },
    { stage: PERFECT_CHAOS, step: 0x0c91bda6 /* chaos7_brown_building_step */, object: 0x0c9a0acc /* brown_building_object */, turn: 'y' },
    { stage: PERFECT_CHAOS, step: 0x0c91be00 /* chaos7_red_building_step */, object: 0x0c9a4cf4 /* red_building_object */, turn: 'y' },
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

const UNIT: Vec3 = { x: 1, y: 1, z: 1 };
const LEVEL: Vec3 = { x: 0, y: 0, z: 0 };

const posed = (mem: Memory, object: number, pos: Vec3, ang: Vec3): Triangle[] => collisionTriangles(mem, object, new Set(), { pos, ang, scl: UNIT });

function turnOf({ turn }: GroundKind, [x, y, z]: SetEntry['ang']): Vec3 {
    switch (turn) {
        case 'xyz':
            return { x, y, z };
        case 'y':
            return { x: 0, y, z: 0 };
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

/** The ground an act's objects add to its land, each placed as its task poses it at rest. An
 * object several characters' files place is there once. No act here has a last-story file of its
 * own (lastStoryFileOf; tools/disc.test.ts checks), so the characters' files are all there is. */
export function placedGround(mem: Memory, stage: number, act: number, files: SetFiles): LandPiece[] {
    const triangles: Triangle[] = [];
    const kinds = new Map(SA_GROUND_KINDS.filter(k => k.stage === stage).map(k => [k.step, k]));
    const names = new Set(kinds.size ? setFilesOf(stage, act, p => files.has(p)).filter(f => f !== undefined) : []);
    const steps = names.size ? objectSteps(mem, stage, act) : [];
    const placed = new Set<string>();
    for (const name of names) {
        for (const e of readSet(files.read(name))) {
            const kind = kinds.get(steps[e.kind] ?? 0);
            const key = JSON.stringify([e.kind, e.pos, e.ang]);
            if (!kind || placed.has(key)) continue;
            placed.add(key);
            const [x, y, z] = e.pos;
            append(triangles, posed(mem, kind.object, { x, y, z }, turnOf(kind, e.ang)));
        }
    }
    if (stage === SA_BRIDGE.stage && act === SA_BRIDGE.act) append(triangles, bridgeTriangles(mem));
    return triangles.length ? [{ flags: SA_SURFACE.solid, triangles }] : [];
}
