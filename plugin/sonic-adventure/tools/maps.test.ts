import { decodeHeights } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import type { Triangle } from '../../dreamcast/ninja.js';
import { cellKey } from '../../map/raster.js';
import { waterOf, actLayer, actMap, bandsByRank, clipToExtent, despeckle, fillPinholes, GROUND_SHADES, groundOf, HEADING_OFFSET_DEG, HEADING_SIGN, SHADED_EDGE, WATER } from './maps.js';
import { SA_SURFACE } from './lands.js';

const p = (x: number, y: number, z: number) => ({ x, y, z });
const flat = [p(0, 0, 0), p(0, 0, 10), p(10, 0, 0)] as const;
const ceiling = [p(0, 50, 0), p(10, 50, 0), p(0, 50, 10)] as const;
const wall = [p(0, 0, 0), p(10, 0, 0), p(0, 10, 0)] as const;
const sorted = (s: ReadonlySet<number>) => [...s].sort((a, b) => a - b);

describe('groundOf', () => {
    it('keeps the floors of solid land: not its walls, not what only draws', () => {
        expect(groundOf([{ flags: SA_SURFACE.solid, triangles: [flat, wall] }, { flags: SA_SURFACE.drawn, triangles: [flat] }])).toEqual([flat]);
    });

    it("SA-05: leaves out a ceiling, whose front faces down: it isn't ground, and would cover the ground under it", () => {
        expect(groundOf([{ flags: SA_SURFACE.solid, triangles: [ceiling, flat] }])).toEqual([flat]);
    });
});

describe('waterOf', () => {
    it('SA-05: takes a surface facing either way: water is drawn, not stood on', () => {
        expect(waterOf([{ flags: SA_SURFACE.water, triangles: [ceiling, flat, wall] }])).toEqual([ceiling, flat]);
    });
});

describe('fillPinholes', () => {
    const ring = (n: number, hole: (i: number, j: number) => boolean) =>
        new Map(
            [...Array(n * n).keys()]
                .map(k => [k % n, Math.floor(k / n)] as const)
                .filter(([i, j]) => !hole(i, j))
                .map(([i, j]) => [cellKey(i, j), i === 0 ? 3 : 5] as const),
        );

    it('fills a small hole walled in by ground, at the lowest height around it', () => {
        /* a 2 × 2 hole in a 6 × 6 floor whose left column is lower */
        const tops = ring(6, (i, j) => i >= 1 && i <= 2 && j >= 2 && j <= 3);
        const filled = fillPinholes(tops);
        expect(filled.size).toBe(36);
        expect(filled.get(cellKey(1, 2))).toBe(3);
    });

    it('leaves a hole big enough to be a place, and the ground’s outside', () => {
        const tops = ring(9, (i, j) => i >= 2 && i <= 6 && j >= 2 && j <= 6);
        expect(fillPinholes(tops).size).toBe(tops.size);
    });
});

describe('bandsByRank', () => {
    it('splits by rank, so one deep pit takes one band, not all the rest', () => {
        const tops = new Map([...Array(100).keys()].map(i => [i, i === 0 ? -10_000 : i]));
        const bands = bandsByRank(tops, 4);
        expect(bands.map(b => b.size).every(n => n >= 15 && n <= 35)).toBe(true);
        expect(bands[0]?.has(0)).toBe(true);
    });

    it('moves an edge to the biggest step in height near the even split', () => {
        /* 48 cells at 0, 52 at 100: the step sits two cells from the even half */
        const tops = new Map([...Array(100).keys()].map(i => [i, i < 48 ? 0 : 100]));
        const [low, high] = bandsByRank(tops, 2);
        expect(low?.size).toBe(48);
        expect(high?.size).toBe(52);
    });
});

describe('despeckle', () => {
    const square = (i0: number, j0: number, n: number) =>
        [...Array(n * n).keys()].map(k => cellKey(i0 + (k % n), j0 + Math.floor(k / n)));

    it('moves a small piece into the band around it, and leaves a piece big enough to be a place', () => {
        const ground = square(0, 0, 10);
        const speck = [cellKey(4, 4), cellKey(5, 4)];
        const plateau = square(20, 0, 5);
        const low = new Set(ground.filter(k => !speck.includes(k)));
        const out = despeckle([low, new Set([...speck, ...plateau])]);
        expect(sorted(out[0] ?? new Set())).toEqual(sorted(new Set(ground)));
        expect(sorted(out[1] ?? new Set())).toEqual(sorted(new Set(plateau)));
    });

    it('keeps a small piece with no other band beside it', () => {
        const island = [cellKey(50, 50)];
        expect([...(despeckle([new Set(square(0, 0, 5)), new Set(island)])[1] ?? [])]).toEqual(island);
    });
});

/* WCAG's contrast ratio of two #rrggbb colours */
function contrast(a: string, b: string): number {
    const lum = (hex: string) => {
        const [r, g, bl] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
        return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (bl ?? 0);
    };
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

describe('colours', () => {
    /* the core's player marker: a white edge round a red arrow (MapMarkers.tsx) */
    const MARKER_EDGE = '#FCFBF8';

    it.each(GROUND_SHADES.map(s => [s]))('keeps the player marker’s edge at 3:1 or more on %s', shade => {
        expect(contrast(MARKER_EDGE, shade)).toBeGreaterThanOrEqual(3);
    });

    it('keeps blue for water: the ground is slate, no more saturated than a grey', () => {
        const saturation = (hex: string) => {
            const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
            return (Math.max(...c) - Math.min(...c)) / Math.max(...c);
        };
        for (const shade of GROUND_SHADES) expect(saturation(shade)).toBeLessThan(0.25);
        expect(saturation(WATER)).toBeGreaterThan(0.6);
    });
});

describe('clipToExtent', () => {
    it('keeps the part of a triangle within the frame', () => {
        const big = [p(-100, 0, -100), p(300, 0, -100), p(-100, 0, 300)] as const;
        const out = clipToExtent([big], { xMin: 0, xMax: 10, zMin: 0, zMax: 10 });
        const xs = out.flatMap(t => t.map(v => v.x));
        const zs = out.flatMap(t => t.map(v => v.z));
        expect(Math.min(...xs)).toBe(0);
        expect(Math.max(...xs)).toBe(10);
        expect(Math.max(...zs)).toBe(10);
        /* the frame's whole square, as triangles */
        const area = out.reduce((a, [q, r, s]) => a + Math.abs((r.x - q.x) * (s.z - q.z) - (s.x - q.x) * (r.z - q.z)) / 2, 0);
        expect(area).toBeCloseTo(100);
        expect(clipToExtent([[p(50, 0, 50), p(60, 0, 50), p(50, 0, 60)]], { xMin: 0, xMax: 10, zMin: 0, zMax: 10 })).toEqual([]);
    });
});

describe('actMap', () => {
    /* a road, one over it, a wall the game shows on the lower one and a barrier it doesn't */
    const road = (y: number): Triangle[] => [
        [p(0, y, 0), p(0, y, 100), p(100, y, 0)],
        [p(100, y, 0), p(0, y, 100), p(100, y, 100)],
    ];
    const upright = (z: number, y1: number): Triangle[] => [[p(0, 0, z), p(100, 0, z), p(0, y1, z)], [p(100, 0, z), p(100, y1, z), p(0, y1, z)]];
    const shown = SA_SURFACE.solid | SA_SURFACE.drawn;
    const map = actMap([
        { flags: shown, triangles: [...road(0), ...road(300), ...upright(20, 40)] },
        { flags: SA_SURFACE.solid, triangles: upright(60, 50) },
    ]);
    const heights = map?.drawing.heights;
    if (!map || !heights) throw new Error('no heights');
    const { triangles, walls } = decodeHeights(heights.data);

    it('SA-23: hands over every road with its height, the lower ones too, where the drawing puts them', () => {
        const corners = Array.from({ length: triangles.length / 3 }, (_, i) => [...triangles.subarray(i * 3, i * 3 + 3)]);
        expect(corners).toHaveLength(12);
        const { scale, tx, ty } = map.affine;
        for (const y of [0, 300]) {
            const [us, vs] = [0, 1].map(k => corners.filter(c => c[2] === y).map(c => c[k] ?? NaN));
            expect([Math.min(...(us ?? [])), Math.max(...(us ?? []))].map(Math.round)).toEqual([tx, scale * 100 + tx].map(Math.round));
            expect([Math.min(...(vs ?? [])), Math.max(...(vs ?? []))].map(Math.round)).toEqual([ty, scale * 100 + ty].map(Math.round));
        }
        expect(heights.reach).toBeGreaterThan(0);
    });

    it('SA-23: draws the walls the game shows, not an unseen barrier', () => {
        const tops = [...walls].filter((_, i) => i % 6 === 5);
        expect(tops).toEqual([40, 40]);
    });

    it('SA-23: keeps only a quiet outline, under the ground, where the app shades it', () => {
        const [first, ...rest] = map.drawing.layers;
        expect([first?.stroke, first?.ground]).toEqual([SHADED_EDGE, undefined]);
        expect(rest.length).toBeGreaterThan(0);
        expect(rest.every(l => l.ground)).toBe(true);
    });
});

describe('actLayer', () => {
    it("SA-06: turns the player's yaw as the game does: 0 faces +x, east on the map, and a larger yaw turns clockwise", () => {
        const map = actMap([{ flags: SA_SURFACE.solid, triangles: [flat] }]);
        if (!map) throw new Error('no map');
        const layer = actLayer({ id: 'a.1-0', name: 'Act 1', rooms: [8] }, map, 1);
        expect([layer.headingOffsetDeg, layer.headingSign]).toEqual([90, 1]);
        expect([HEADING_OFFSET_DEG, HEADING_SIGN]).toEqual([90, 1]);
        /* +x is drawn rightwards and +z downwards, so (cos, sin) turns clockwise on screen */
        const [ux, uz, , vx, vz] = layer.affine;
        expect(ux).toBeGreaterThan(0);
        expect(vz).toBeGreaterThan(0);
        expect([uz, vx]).toEqual([0, 0]);
        expect(layer.landmarks?.length).toBeGreaterThan(0);
    });

    it('draws no map for land with no ground', () => {
        expect(actMap([{ flags: SA_SURFACE.solid, triangles: [wall] }])).toBeUndefined();
    });
});
