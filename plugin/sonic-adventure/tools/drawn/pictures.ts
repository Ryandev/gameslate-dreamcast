import type { AssetOutput } from '@mabelguide/sdk';
import type { Memory } from '../../../dreamcast/memory.js';
import { decompressPrs } from '../../../dreamcast/prs.js';
import { hasFloors } from '../floors.js';
import type { SetFiles } from '../pins.js';
import { SA_STAGES } from '../../places.js';
import { actName } from '../../rooms.js';
import { paintScene, sceneOf, worthDrawing, type Scene } from './act.js';
import { Textures } from './textures.js';

/* An act's pictures, a floor to a part, each its own asset: the app's Render map, beside the Outline (maps.ts). */
export const DRAWN = 'drawn.';

/** The texture archive of each act's land, by stage: the one the game pairs with the texture list the land names (Egg Hornet's and Egg Viper's by their name and count: the game pairs those in code). */
export const ACT_TEXTURES: ReadonlyMap<number, readonly string[]> = new Map([
    [0, ['ADV_EC32']],
    [1, ['BEACH01', 'BEACH02', 'BEACH03']],
    [2, ['WINDY01', 'WINDY02', 'WINDY03']],
    [3, ['TWINKLE01', 'TWINKLE02', 'TWINKLE03']],
    [4, ['HIGHWAY01', 'HIGHWAY02', 'HIGHWAY03']],
    [5, ['MOUNTAIN01', 'MOUNTAIN02', 'MOUNTAIN03']],
    [6, ['SKYDECK01', 'SKYDECK02', 'SKYDECK03']],
    [7, ['RUIN01', 'RUIN02', 'RUIN03']],
    [8, ['ICECAP01', 'ICECAP02', 'ICECAP03', 'ICECAP02']],
    [9, ['CASINO01', 'CASINO02', 'CASINO03', 'CASINO04']],
    [10, ['FINALEGG1', 'FINALEGG2', 'FINALEGG3']],
    [12, ['HOTSHELTER1', 'HOTSHELTER2', 'HOTSHELTER3']],
    [15, ['LM_CHAOS0']],
    [16, ['LM_CHAOS2']],
    [17, ['CHAOS4_TIKEI']],
    [18, ['LM_CHAOS6', 'LM_CHAOS6_2']],
    [19, ['LM_CHAOS7_0']],
    [20, ['EGM1LAND']],
    [21, ['EGM2_TIKEI']],
    [22, ['EGM3CHIKEI']],
    [23, ['E101R_TIKEI']],
    [24, ['E101_TIKEI']],
    [25, ['E101R_TIKEI']],
    [26, ['ADVSS00', 'ADVSS01', 'ADVSS02', 'ADVSS03', 'ADVSS04', 'ADVSS05']],
    [29, ['ADV_EC00', 'ADV_EC01', 'ADV_EC02', 'ADV_EC03', 'ADV_EC04', 'ADV_EC05']],
    [32, ['ADV_EC30', 'ADV_EC31', 'ADV_EC32', 'ADV_EC33', 'ADV_EC34', 'ADV_EC35']],
    [33, ['ADV_MR00', 'ADV_MR01', 'ADV_MR02', 'ADV_MR03']],
    [34, ['PAST00', 'PAST01', 'PAST02']],
    [35, ['MINI_CART01', 'MINI_CART02', 'MINI_CART03', 'MINI_CART04', 'MINI_CART05', 'MINI_CART06']],
    [38, ['SANDBOARD']],
    [39, ['GARDEN00']],
    [40, ['GARDEN01']],
    [41, ['GARDEN02']],
    [42, ['AL_RACE01', 'AL_RACE02']],
]);

/** The most floors an act has (floors.ts): each is a part of its own, so one picture is held at a time. */
const MOST_FLOORS = 4;

interface DrawnMap {
    readonly id: string;
    readonly label: string;
    /** the id of the place its map is of */
    readonly place: string;
    /** the map layer it's the picture of */
    readonly layer: string;
    /** the layer it's of when the act turns out to have no floors, as the outline names it */
    readonly whole: string;
    readonly stage: number;
    readonly act: number;
    readonly floor: number;
    readonly archive: string;
}

/** The maps whose textures are on the disc, each once (Station Square's three stage numbers are one), a stage's together. */
export function drawnMaps(files: SetFiles | undefined): DrawnMap[] {
    return [...ACT_TEXTURES].flatMap(([stage, archives]) => {
        const place = SA_STAGES.get(stage);
        if (!place) return [];
        return archives.flatMap((file, act) =>
            Array.from({ length: hasFloors(stage, act) ? MOST_FLOORS : 1 }, (_, floor): DrawnMap => {
                const level = hasFloors(stage, act) ? `-${floor + 1}f` : '';
                const label = `Map picture: ${place.name}, ${actName(stage, act)}${level && `, floor ${floor + 1}`}`;
                return { id: `${DRAWN}${stage}-${act}${level}`, label, place: place.id, layer: `${place.id}.${stage}-${act}${level}`, whole: `${place.id}.${stage}-${act}`, stage, act, floor, archive: `SONICADV/${file}.PRS` };
            }),
        );
    }).filter(m => files?.has(m.archive));
}

/** Builds the pictures of one disc, keeping the last act's land and textures for its next floor. */
export function drawer(): (id: string, memOf: (stage: number) => Memory, files: SetFiles) => AssetOutput[] {
    let last: { key: string; scene: Scene } | undefined;
    return (id, memOf, files) => {
        const map = drawnMaps(files).find(m => m.id === id);
        if (!map) throw new Error(`no asset ${id}`);
        const { stage, act, floor, archive } = map;
        const key = `${stage}-${act}`;
        if (last?.key !== key) {
            last = undefined;
            last = { key, scene: sceneOf(memOf(stage), stage, act, files, new Textures(decompressPrs(files.read(archive)))) };
        }
        if (last.scene.cuts.length >= MOST_FLOORS) throw new Error(`${map.label}: more than ${MOST_FLOORS} floors`);
        const picture = paintScene(last.scene, floor);
        /* none for a floor the act doesn't have, or a map that's mostly bare: the app shows the outline */
        if (!picture || !worthDrawing(picture)) return [];
        const { width, height, pixels } = picture;
        return [{ kind: 'image', purpose: 'map', id: last.scene.cuts.length ? map.layer : map.whole, encoding: { format: 'webp', quality: 85 }, width, height, pixels }];
    };
}
