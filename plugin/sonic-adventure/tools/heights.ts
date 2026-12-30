import { encodeHeights, type FloorplanDrawingOutput } from '@mabelguide/sdk';
import type { Triangle } from '../../dreamcast/ninja.js';
import type { Affine } from '../../map/drawing.js';
import type { WallPart } from './walls.js';

/*
 * An act's ground and walls with their heights, beside its drawing, so the app shades the ground by
 * its height relative to the player (the core's MAP-65 to MAP-77). The drawing's own layers stay
 * what an app without heights, or a device without WebGL2, shows.
 */

/** The height difference where the grey stops changing, in world units: about a stage's climb from
 * one stretch to the next (the maintainer's pick from a picture, 2026-12-23). */
export const HEIGHTS_REACH = 900;

/** The heights of a drawing framed by `a`: heights in world units, x and y in the drawing's. */
export function heightsOf(a: Affine, ground: readonly Triangle[], walls: readonly WallPart[]): NonNullable<FloorplanDrawingOutput['heights']> {
    const u = (x: number) => a.scale * x + a.tx;
    const v = (z: number) => a.scale * z + a.ty;
    return {
        data: encodeHeights({
            triangles: ground.map(t => t.flatMap(p => [u(p.x), v(p.z), p.y])),
            walls: walls.map(({ from, to, bottom, top }) => [u(from[0]), v(from[1]), u(to[0]), v(to[1]), bottom, top]),
        }),
        reach: HEIGHTS_REACH,
    };
}
