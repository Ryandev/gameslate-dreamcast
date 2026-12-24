/*
 * Which stages and acts have a map: the acts whose land `world_lands` names (1ST_READ.BIN, the
 * US disc; read by tools/lands.ts and held to this table by the disc-gated test), as the state's
 * room numbers. An act's map is a layer of its place's map, and the state names the layer by
 * `roomId`, stage × 8 + act (STAGE_ACTS is 8): Station Square's three stage numbers and an
 * Egg Carrier's outside and inside are one place each, so the stage is part of the room.
 */

/** src/stage/stage.h's STAGE_ACTS. */
export const SA_STAGE_ACTS = 8;

/** Each stage with land, and how many acts (from act 0) have one. */
export const SA_LAND_ACTS: ReadonlyMap<number, number> = new Map([
    [0, 1],
    [1, 3],
    [2, 3],
    [3, 3],
    [4, 3],
    [5, 3],
    [6, 3],
    [7, 3],
    [8, 4],
    [9, 4],
    [10, 3],
    [12, 3],
    [15, 1],
    [16, 1],
    [17, 1],
    [18, 2],
    [19, 1],
    [20, 1],
    [21, 1],
    [22, 1],
    [23, 1],
    [24, 1],
    [25, 1],
    [26, 6],
    [27, 6],
    [28, 6],
    [29, 6],
    [32, 6],
    [33, 4],
    [34, 3],
    [35, 6],
    [38, 2],
    [39, 1],
    [40, 1],
    [41, 1],
    [42, 2],
]);

/** The room number the state gives a stage's act. */
export const saRoomId = (stage: number, act: number): number => stage * SA_STAGE_ACTS + act;

/** Whether the act has land, so a map layer to put the player on. */
export function hasLand(stage: number, act: number): boolean {
    const acts = SA_LAND_ACTS.get(stage);
    return acts !== undefined && Number.isInteger(act) && act >= 0 && act < acts;
}

/* stage_group (src/stage/stage.c): action stages and bosses to 25, mini-games 35 to 38, whose
 * acts the HUD counts; the rest are fields and gardens, whose acts are areas */
const ACTION_LAST = 25;
const MINI_GAME_FIRST = 35;
const MINI_GAME_LAST = 38;
/* the Egg Carrier's outside and inside, two stages of one place */
const EGG_CARRIER_SIDES: ReadonlyMap<number, string> = new Map([
    [29, 'Outside'],
    [32, 'Inside'],
]);

/** An act's layer name: Act n in an action stage or a mini-game, Area n in a field (the Egg
 * Carrier's saying which side). */
export function actName(stage: number, act: number): string {
    if (stage <= ACTION_LAST || (stage >= MINI_GAME_FIRST && stage <= MINI_GAME_LAST)) return `Act ${act + 1}`;
    const side = EGG_CARRIER_SIDES.get(stage);
    return side ? `${side}, area ${act + 1}` : `Area ${act + 1}`;
}
