import { describe, expect, it } from 'vitest';
/* copied with drawing.ts from mabelguide-gamecube's plugin/wind-waker/tools/drawing.test.ts, less its colours */
import { calibration, computeAffine } from './drawing.js';

describe('computeAffine', () => {
    it('fits the extent to the canvas, centred, by its tighter side', () => {
        /* 10000 × 10000: the canvas's 790 of height binds before its 840 of width */
        expect(computeAffine({ xMin: 0, xMax: 10000, zMin: 0, zMax: 10000 }, 1)).toEqual({ scale: 0.079, tx: 105, ty: 80 });
        /* 20000 wide, 1000 deep: the width binds */
        expect(computeAffine({ xMin: -10000, xMax: 10000, zMin: 0, zMax: 1000 }, 1).scale).toBe(0.042);
    });

    it('frames an extent narrower than the least span as if it were that wide', () => {
        const small = computeAffine({ xMin: 0, xMax: 100, zMin: 0, zMax: 100 }, 1500);
        expect(small.scale).toBeCloseTo(790 / 1500, 6);
        /* still centred on the small extent */
        expect(small.scale * 50 + small.tx).toBeCloseTo(500, 1);
        expect(small.scale * 50 + small.ty).toBeCloseTo(475, 1);
    });
});

describe('calibration', () => {
    it("puts three pins whose world points map back to the canvas's reference points", () => {
        const a = computeAffine({ xMin: -1234, xMax: 5678, zMin: 300, zMax: 4000 }, 1500);
        const pins = calibration(a, 42);
        expect(pins.map(p => p.id)).toEqual(['ref_0', 'ref_1', 'ref_2']);
        const onMap = pins.map(({ world: [x, , z] }) => [Math.round(a.scale * x + a.tx), Math.round(a.scale * z + a.ty)]);
        expect(onMap).toEqual([
            [250, 250],
            [750, 250],
            [500, 700],
        ]);
        expect(pins.every(p => p.world[1] === 42 && p.kind === 'calibration')).toBe(true);
    });
});
