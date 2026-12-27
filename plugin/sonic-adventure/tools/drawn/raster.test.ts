import { expect, it } from 'vitest';
import { either, heightsOf, spread, type Box } from './raster.js';

const same = (n: number): number => n;
const point = (x: number, y: number, z: number) => ({ x, y, z });
/* a 2 by 2 pixel square of ground at (5, 5), in a box that starts at (3, 3) */
const BOX: Box = { x0: 3, y0: 3, w: 6, h: 6 };
const GROUND = [[point(5, 1, 5), point(5, 1, 7), point(7, 1, 5)] as const, [point(7, 1, 5), point(5, 1, 7), point(7, 1, 7)] as const];
const [ROW, LEFT] = [2 * 6, 2];

it('lists the pixels with a height once each, in order, by the box', () => {
    const higher = [[point(5, 4, 5), point(5, 4, 7), point(7, 4, 5)] as const, [point(7, 4, 5), point(5, 4, 7), point(7, 4, 7)] as const];
    const { at, on } = heightsOf([...GROUND, ...higher], same, same, BOX);
    expect([...on]).toEqual([ROW + LEFT, ROW + LEFT + 1, ROW + 6 + LEFT, ROW + 6 + LEFT + 1]);
    expect(at[ROW + LEFT]).toBe(4);
    expect(at[0]).toBeNaN();
});

it('spreads a height one pixel a step to the sides, and lists what either has', () => {
    const ground = heightsOf(GROUND, same, same, BOX);
    const near = spread(ground, BOX.w, 1);
    expect(near.on).toHaveLength(4 + 8);
    expect(near.at[ROW + LEFT - 1]).toBe(1);
    expect(near.at[LEFT - 1 + 6]).toBeNaN();
    const sea = heightsOf([[point(3, 0, 3), point(3, 0, 4), point(4, 0, 3)] as const], same, same, BOX);
    expect([...either(near, sea)]).toEqual([...sea.on, ...near.on].sort((a, b) => a - b));
});
