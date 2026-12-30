import { describe, expect, it, vi } from 'vitest';
import type { Triangle } from '../../dreamcast/ninja.js';
import { decodeHeights, type FloorplanDrawingOutput } from '@mabelguide/sdk';
import { cellColumns, stackedLevels } from '../../map/raster.js';
import { SA_LAND_ACTS } from '../rooms.js';
import { ABOVE, actFloors, BELOW, FLOOR_SHADES, floorCuts, hasFloors, HEADROOM, SA_FLOOR_ACTS, WALL } from './floors.js';
import { SA_SURFACE } from './lands.js';
import { actMap, clipBelow, SHADED_EDGE, WATER } from './maps.js';

/* an act's grid is drawn floor by floor: past vitest's 5 s on a loaded machine (2026-12-23); not a
 * budget */
vi.setConfig({ testTimeout: 60_000 });

const p = (x: number, y: number, z: number) => ({ x, y, z });
/* a level floor facing up */
const floor = (x0: number, x1: number, y: number, z0 = 0, z1 = 400): Triangle[] => [
    [p(x0, y, z0), p(x0, y, z1), p(x1, y, z0)],
    [p(x1, y, z0), p(x0, y, z1), p(x1, y, z1)],
];
/* a wall along x at z = 0, its front towards +z */
const wall = (x0: number, x1: number, y0: number, y1: number): Triangle[] => [
    [p(x0, y0, 0), p(x1, y0, 0), p(x0, y1, 0)],
    [p(x1, y0, 0), p(x1, y1, 0), p(x0, y1, 0)],
];
const solid = (triangles: readonly Triangle[]) => [{ flags: SA_SURFACE.solid, triangles }];
const CELL = 4;
const cutsOf = (triangles: readonly Triangle[]) => floorCuts(stackedLevels(cellColumns(triangles, CELL), HEADROOM));

describe('floorCuts', () => {
    it('parts two floors close under the upper one, so a jump stays on the lower', () => {
        const [cut, ...rest] = cutsOf([...floor(0, 400, 0), ...floor(0, 400, 200)]);
        expect(rest).toEqual([]);
        expect(cut).toBeGreaterThan(150);
        expect(cut).toBeLessThanOrEqual(200);
    });

    it('parts three floors twice, lowest first', () => {
        const cuts = cutsOf([...floor(0, 400, -100), ...floor(0, 400, 100), ...floor(0, 400, 300)]);
        expect(cuts).toHaveLength(2);
        expect(cuts[0]).toBeGreaterThan(-100);
        expect(cuts[0]).toBeLessThanOrEqual(100);
        expect(cuts[1]).toBeGreaterThan(100);
        expect(cuts[1]).toBeLessThanOrEqual(300);
    });

    it('makes at most four floors', () => {
        expect(cutsOf([0, 100, 200, 300, 400, 500].flatMap(y => floor(0, 400, y)))).toHaveLength(3);
    });

    it('leaves one floor where nothing stacks, or only a small thing does', () => {
        expect(cutsOf([...floor(0, 200, 0), ...floor(200, 400, 200)])).toEqual([]);
        /* a crate's top, 20 by 20 */
        expect(cutsOf([...floor(0, 400, 0), ...floor(100, 120, 100, 100, 120)])).toEqual([]);
        /* shelves over it all, a twentieth of the ground: big enough to stack, too small a floor */
        expect(cutsOf([...floor(0, 400, 0), ...floor(0, 20, 100)])).toEqual([]);
    });

    it('leaves a small stack together rather than cut a wide slope in two to part it', () => {
        /* two floors, a ramp from the upper one's height up to 300, and a balcony over an end of it */
        const ramp: Triangle[] = [
            [p(400, 200, 0), p(400, 200, 60), p(1200, 300, 0)],
            [p(1200, 300, 0), p(400, 200, 60), p(1200, 300, 60)],
        ];
        const cuts = cutsOf([...floor(0, 400, 0, 0, 60), ...floor(0, 400, 200, 0, 60), ...ramp, ...floor(0, 140, 250, 0, 60)]);
        expect(cuts).toHaveLength(1);
        expect(cuts[0]).toBeLessThanOrEqual(200);
    });

    it('cuts beside a floor that stacks with nothing, not through it', () => {
        /* two floors at 0 and 200, and a wide one off to the side at 190 */
        const [cut, ...rest] = cutsOf([...floor(0, 400, 0), ...floor(0, 400, 200), ...floor(400, 1200, 190)]);
        expect(rest).toEqual([]);
        expect(cut).toBeLessThanOrEqual(190 - 20);
    });
});

/* the layers of a drawing in one paint */
const painted = (d: FloorplanDrawingOutput | undefined, key: 'fill' | 'stroke', colours: readonly string[]) =>
    (d?.layers ?? []).filter(l => colours.includes(l[key] ?? '')).flatMap(l => l.paths);
/* how far across the page paths reach, in the drawing's units */
const across = (paths: readonly string[]) => {
    const us = paths.flatMap(d => [...d.matchAll(/[ML](-?[\d.]+),/g)].map(m => Number(m[1])));
    return us.length ? [Math.min(...us), Math.max(...us)] : [];
};

describe('actFloors', () => {
    /* a hall from x 0 to 600; a room over its left half, 0 to 300; a wing beside the hall, 600 to
     * 800, upstairs only. A wall upstairs from 0 to 300, one downstairs from 0 to 600 */
    const land = solid([...floor(0, 600, 0), ...floor(0, 300, 200), ...floor(600, 800, 200), ...wall(0, 600, 0, 60), ...wall(0, 300, 200, 260)]);
    const act = actFloors(land);
    const [lower, upper] = act?.floors ?? [];
    const u = (x: number) => Math.round((lower?.map.affine.scale ?? 0) * x + (lower?.map.affine.tx ?? 0));
    const reach = (d: FloorplanDrawingOutput | undefined, key: 'fill' | 'stroke', colours: readonly string[]) => across(painted(d, key, colours)).map(Math.round);

    it('SA-20: names the floors from the lowest, each reaching to the next, the ends past the ground', () => {
        expect(act?.floors.map(f => f.name)).toEqual(['1F', '2F']);
        expect(lower?.yRange[1]).toBe(upper?.yRange[0]);
        expect(lower?.yRange[0]).toBeLessThan(0);
        expect(upper?.yRange[1]).toBeGreaterThan(200);
        expect([lower?.map.refY, upper?.map.refY]).toEqual([0, 200]);
    });

    it("SA-20: frames every floor as the act's one map would be, so nothing jumps as the player climbs", () => {
        expect(lower?.map.affine).toEqual(actMap(land)?.affine);
        expect(upper?.map.affine).toEqual(lower?.map.affine);
    });

    it('SA-21: draws the floor light, the one below it dark, and the one above only an outline', () => {
        expect(reach(lower?.map.drawing, 'fill', FLOOR_SHADES)).toEqual([u(0), u(600)]);
        expect(painted(lower?.map.drawing, 'fill', [BELOW])).toEqual([]);
        /* the wing upstairs, with nothing under it; the room over the hall isn't drawn */
        expect(reach(lower?.map.drawing, 'stroke', [ABOVE])).toEqual([u(600), u(800)]);
        expect(painted(lower?.map.drawing, 'fill', [ABOVE])).toEqual([]);

        expect(reach(upper?.map.drawing, 'fill', FLOOR_SHADES)).toEqual([u(0), u(800)]);
        expect(reach(upper?.map.drawing, 'fill', [BELOW])).toEqual([u(300), u(600)]);
        expect(painted(upper?.map.drawing, 'stroke', [ABOVE])).toEqual([]);
    });

    it("SA-21: draws each floor's own walls in white, over everything", () => {
        expect(reach(lower?.map.drawing, 'stroke', [WALL])).toEqual([u(0), u(600)]);
        expect(reach(upper?.map.drawing, 'stroke', [WALL])).toEqual([u(0), u(300)]);
        for (const f of act?.floors ?? []) expect(f.map.drawing.layers.at(-1)?.stroke).toBe(WALL);
    });

    it('SA-21: keeps the floors below darker than the floor shown', () => {
        const light = (hex: string) => [1, 3, 5].reduce((sum, i) => sum + parseInt(hex.slice(i, i + 2), 16), 0);
        for (const shade of FLOOR_SHADES) expect(light(shade)).toBeGreaterThan(1.5 * light(BELOW));
    });

    it('draws water on the floors it reaches down to, and over', () => {
        const wet = (triangles: readonly Triangle[]) =>
            actFloors([...land, { flags: SA_SURFACE.water, triangles }])?.floors.map(f => painted(f.map.drawing, 'fill', [WATER]).length);
        expect(wet(floor(0, 300, 210))).toEqual([0, 1]);
        /* a fall from upstairs to downstairs */
        expect(wet([[p(0, 20, 0), p(0, 20, 400), p(300, 250, 0)]])).toEqual([1, 1]);
    });

    it('SA-21: shades a floor lighter where it is higher, and outlines those above it thinly', () => {
        const [stepped] = actFloors(solid([...floor(0, 300, 0), ...floor(300, 600, 15), ...floor(0, 250, 200), ...floor(600, 800, 200)]))?.floors ?? [];
        const [dark, light] = FLOOR_SHADES;
        const sum = (hex = '') => [1, 3, 5].reduce((n, i) => n + parseInt(hex.slice(i, i + 2), 16), 0);
        expect(sum(light)).toBeGreaterThan(sum(dark));
        const middle = (reaches: readonly number[]) => ((reaches[0] ?? 0) + (reaches[1] ?? 0)) / 2;
        const [low, high] = [dark ?? '', light ?? ''].map(c => middle(reach(stepped?.map.drawing, 'fill', [c])));
        expect(low).toBeLessThan(high ?? 0);
        const outline = stepped?.map.drawing.layers.find(l => l.stroke === ABOVE);
        expect(outline?.strokeWidth).toBeLessThanOrEqual(1);
    });

    it("SA-21: draws a floor's highest ground at a spot: a stage's wall rises from the stage, not the floor under it", () => {
        const stage = floor(440, 460, 40, 0, 200);
        const backdrop = wall(440, 460, 40, 90).map(([a, b, c]): Triangle => [{ ...a, z: 50 }, { ...b, z: 50 }, { ...c, z: 50 }]);
        /* a landing at 30 keeps the cut from going under the stage */
        const landing = floor(600, 800, 30);
        const hall = actFloors(solid([...floor(0, 600, 0), ...floor(0, 300, 200), ...landing, ...stage, ...backdrop]));
        expect(hall?.floors).toHaveLength(2);
        expect(reach(hall?.floors[0]?.map.drawing, 'stroke', [WALL])).toEqual([440, 460].map(x => Math.round((hall?.floors[0]?.map.affine.scale ?? 0) * x + (hall?.floors[0]?.map.affine.tx ?? 0))));
    });

    it('SA-23: hands over the floor and those under it with their heights, and no ground above it', () => {
        const heights = act?.floors.map(f => {
            const { heights } = f.map.drawing;
            if (!heights) throw new Error('no heights');
            const { triangles, walls } = decodeHeights(heights.data);
            return { ground: [...new Set(triangles.filter((_, i) => i % 3 === 2))].sort((a, b) => a - b), walls: [...walls].filter((_, i) => i % 6 >= 4) };
        });
        expect(heights?.map(h => h.ground)).toEqual([[0], [0, 200]]);
        /* each floor's own walls: a wall's bottom and top, for its two triangles */
        expect(heights?.map(h => h.walls)).toEqual([[0, 60, 0, 60], [200, 260, 200, 260]]);
        /* what heights replace: the floors and walls, not the outline of the floor above */
        const kept = act?.floors[0]?.map.drawing.layers.filter(l => !l.ground && !l.walls).map(l => l.stroke);
        expect(kept).toEqual([ABOVE, SHADED_EDGE]);
        expect(act?.floors[0]?.map.drawing.layers.filter(l => l.walls).map(l => l.stroke)).toEqual([WALL]);
    });

    it('SA-23: cuts a ramp off where the next floor starts', () => {
        const ramp: Triangle = [p(0, 0, 0), p(0, 0, 100), p(100, 200, 0)];
        const kept = clipBelow([ramp], 50).flat();
        expect(Math.max(...kept.map(q => q.y))).toBe(50);
        expect(Math.max(...kept.map(q => q.x))).toBe(25);
        expect(clipBelow([ramp], 200)).toEqual([ramp]);
        expect(clipBelow([ramp], -1)).toEqual([]);
        /* level ground at the cut, and a slope that only touches it, are the next floor's */
        const slope: Triangle = [p(0, 50, 0), p(0, 90, 100), p(100, 90, 0)];
        expect(clipBelow([...floor(0, 100, 50), slope], 50)).toEqual([]);
    });

    it('SA-20: takes a level with headroom under it for a floor, and one without for the same floor', () => {
        const over = (y: number) => actFloors(solid([...floor(0, 400, 0), ...floor(0, 400, y)]))?.floors.length;
        expect([over(24), over(40)]).toEqual([undefined, 2]);
    });

    it('SA-20: puts a thing on the floor of the ground under it, however high it floats', () => {
        /* on the hall's floor; high over the hall where no room is above; on, sunk a little into,
         * and floating over the room; over no ground at all */
        const at = (x: number, y: number) => act?.floorAt([x, y, 200]);
        expect([at(450, 0), at(450, 230), at(150, 200), at(150, 197), at(150, 350), at(150, 190), at(150, 99)]).toEqual([0, 0, 1, 1, 1, 0, 0]);
        expect([act?.floorAt([-900, 0, 0]), act?.floorAt([-900, 250, 0])]).toEqual([0, 1]);
    });

    it('SA-20: puts a thing under a low slab on the floor it stands on, and one low on a steep slope on the slope', () => {
        const slab = actFloors(solid([...floor(0, 600, 0), ...floor(0, 600, 200), ...floor(100, 200, 220, 100, 300)]));
        expect(slab?.floors).toHaveLength(2);
        expect(slab?.floorAt([150, 200, 200])).toBe(1);
        /* cells 10 wide, the slope rising 2 in 1.2: its foot is 8 under its first cell's middle */
        const steep: Triangle[] = [
            [p(3900, 200, 0), p(3900, 200, 400), p(4000, 370, 0)],
            [p(4000, 370, 0), p(3900, 200, 400), p(4000, 370, 400)],
        ];
        const hill = actFloors(solid([...floor(0, 4000, 0), ...floor(0, 3900, 200), ...steep]));
        const along = Array.from({ length: 99 }, (_, i) => 3901 + i);
        expect(along.filter(x => hill?.floorAt([x, 200 + (x - 3900) * 1.7, 200]) !== 1)).toEqual([]);
    });

    it("SA-20: keeps a flight far over the act's highest ground on the top floor", () => {
        expect(upper?.yRange[1]).toBeGreaterThan(5000);
    });

    it('is no floors for an act whose ground is one', () => {
        expect(actFloors(solid(floor(0, 400, 0)))).toBeUndefined();
        expect(actFloors([])).toBeUndefined();
    });
});

describe('the acts with floors', () => {
    it('SA-20: are the indoor acts whose floors stack, each with land', () => {
        for (const [stage, acts] of SA_FLOOR_ACTS) for (const act of acts) expect(act, `stage ${stage}`).toBeLessThan(SA_LAND_ACTS.get(stage) ?? 0);
        /* from SA-20's list, apart from the table: by stage, whether each act has floors */
        const listed: ReadonlyArray<readonly [string, number, string]> = [
            ['Twinkle Park', 3, '-F-'],
            ['Ice Cap', 8, '-F-F'],
            ['Casinopolis', 9, 'FFF-'],
            ['Final Egg', 10, '-FF'],
            ['Hot Shelter', 12, 'FFF'],
            ['E-101 Beta', 24, 'F'],
            ['Station Square', 26, '-F----'],
            ['the Egg Carrier outside', 29, 'FFF--F'],
            ['the Egg Carrier inside', 32, 'FF--FF'],
            ['Mystic Ruins', 33, '---F'],
            /* they climb in the open */
            ['Windy Valley', 2, '---'],
            ['Speed Highway', 4, '---'],
            ['Sky Deck', 6, '---'],
        ];
        const shown = (stage: number, acts: number) => Array.from({ length: acts }, (_, act) => (hasFloors(stage, act) ? 'F' : '-')).join('');
        expect(listed.map(([name, stage, acts]) => [name, shown(stage, acts.length)])).toEqual(listed.map(([name, , acts]) => [name, acts]));
        expect([...SA_FLOOR_ACTS.keys()].filter(stage => !listed.some(l => l[1] === stage))).toEqual([]);
    });
});
