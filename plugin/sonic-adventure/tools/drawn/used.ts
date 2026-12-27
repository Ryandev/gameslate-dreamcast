import type { Memory } from '../../../dreamcast/memory.js';
import type { SetFiles } from '../pins.js';
import { lastStoryFileOf, objectSteps, readSet, setFilesOf } from '../sets.js';
import type { Spot } from './roofs.js';

/*
 * The things an act places for the player to use or collect that the map has no pin for: rings,
 * springs, dash panels, switches, levers, hints and the enemies it doesn't name. Where one stands the player goes, so its ground is
 * no roof (roofs.ts). Scenery, walls no one sees and hazards say nothing: a lamp stands on a roof too.
 * The steps are the US disc's, from reshaped/sonic-adventure's config/us symbols (facts only).
 */

/** Kinds of the main program: any stage may place them. */
const EVERYWHERE: ReadonlySet<number> = new Set([
    0x8c0869e8 /* ring_step */,
    0x8c087b80 /* ring_group_step */,
    0x8c061c40 /* line_ring_init */,
    0x8c062020 /* line_ring_v_init */,
    0x8c05a360 /* dash_ring_step */,
    0x8c059b48 /* dash_panel_step */,
    0x8c05eb76 /* panel_start: the panels Tails and Sonic spring between */,
    0x8c065800 /* spring_step */,
    0x8c065ee4 /* spring_b_step */,
    0x8c067e40 /* spring_h_start */,
    0x8c063100 /* rocket_h_step */,
    0x8c063360 /* rocket_v_step */,
    0x8c063480 /* rocket_vs_step */,
    0x8c067480 /* switch_step */,
    0x8c060460 /* tikal_init: the hint orbs */,
    0x8c060d40 /* hint_init */,
    0x8c061920 /* knuckles_hint_init */,
    0x8c0f8e10 /* robo_init: an enemy Ref has no name for */,
]);

/** Kinds of one stage's module, by stage: modules share addresses. */
const IN_STAGE: ReadonlyMap<number, readonly number[]> = new Map([
    [1, [0x0c901a28 /* dolphin_switch_step */, 0x0c9012e0 /* beach_jump_step */]],
    [3, [0x0c906900 /* tp_ring_step */, 0x0c9126c0 /* cart_dash_panel_step */, 0x0c912ac0 /* cart_jump_panel_step */, 0x0c903324 /* catapult_step */]],
    [4, [0x0c90b2c0 /* ring_2_step */]],
    [5, [0x0c904940 /* monkey_bars_1_step */, 0x0c904970 /* monkey_bars_2_step */, 0x0c9049d4 /* monkey_bars_6_step */]],
    [6, [0x0c90ad0c /* lever_step */, 0x0c903340 /* untei_start: monkey bars */]],
    [7, [0x0c905f9c /* gravity_panel_step */, 0x0c905622 /* panel_switch_step */, 0x0c903060 /* jump_stand_step */]],
    [8, [0x0c905840 /* ice_jump_step */]],
    [10, [0x0c90c7f0 /* gacha_robot_step: another */]],
    [12, [0x0c91408a /* shelter_switch_step */, 0x0c913d40 /* gate_switch_step */, 0x0c9011a0 /* handle_step */]],
]);

/** Where an act's files place such things, for any character or in the last story. */
export function usedSpots(mem: Memory, stage: number, act: number, files: SetFiles): Spot[] {
    const has = (p: string) => files.has(p);
    const names = new Set([...setFilesOf(stage, act, has), lastStoryFileOf(stage, act, has)].filter(f => f !== undefined));
    if (!names.size) return [];
    const steps = objectSteps(mem, stage, act);
    const here = IN_STAGE.get(stage) ?? [];
    return [...names].flatMap(name =>
        readSet(files.read(name))
            .filter(e => {
                const step = steps[e.kind];
                return step !== undefined && (EVERYWHERE.has(step) || here.includes(step));
            })
            .map(e => e.pos),
    );
}
