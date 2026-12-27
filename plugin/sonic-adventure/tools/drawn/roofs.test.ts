import { describe, expect, it } from 'vitest';
import type { Triangle } from '../../../dreamcast/ninja.js';
import { ROOM, roofsOf, type Spot } from './roofs.js';

const CELL = 10;
/* a square of ground, its height at each end of x */
const square = (from: number, to: number, y: number, far = y): Triangle[] => {
    const p = (x: number, z: number) => ({ x, y: x === from ? y : far, z });
    return [
        [p(from, 0), p(from, 100), p(to, 0)],
        [p(to, 0), p(from, 100), p(to, 100)],
    ];
};
const ROOM_FLOOR = square(0, 200, 0);
const ROOF = square(0, 100, 80);
const INSIDE: Spot = [55, 3, 55];
const ON_ROOF: Spot = [45, 82, 45];

describe('roofsOf', () => {
    it('SA-37: ground over a pin, with none of its own, is a roof', () => {
        expect([...roofsOf([...ROOF, ...ROOM_FLOOR], CELL, { pins: [INSIDE], used: [] }, [])]).toEqual(ROOF);
    });

    it.each<readonly [string, readonly Triangle[], readonly Spot[]]>([
        ['a pin of its own', [...ROOM_FLOOR, ...ROOF], [INSIDE, ON_ROOF]],
        ['a slope down to where one stands', [...ROOM_FLOOR, ...ROOF, ...square(100, 190, 80, 0)], [INSIDE, [195, 0, 50]]],
        ['no pin under it', [...ROOM_FLOOR, ...ROOF], [[150, 0, 50]]],
        ['no pin anywhere', [...ROOM_FLOOR, ...ROOF], []],
    ])('SA-37: ground with %s is no roof', (_, ground, spots) => {
        expect(roofsOf(ground, CELL, { pins: spots, used: [] }, []).size).toBe(0);
    });

    it('SA-37: a ring or a spring on ground makes it none, and one under it says nothing', () => {
        expect(roofsOf([...ROOM_FLOOR, ...ROOF], CELL, { pins: [INSIDE], used: [ON_ROOF] }, []).size).toBe(0);
        expect(roofsOf([...ROOM_FLOOR, ...ROOF], CELL, { pins: [INSIDE], used: [INSIDE] }, []).size).toBe(ROOF.length);
        expect(roofsOf([...ROOM_FLOOR, ...ROOF], CELL, { pins: [], used: [INSIDE] }, []).size).toBe(0);
    });

    it('SA-37: a spring at the edge of ground, in a cell mostly past it, stands on it', () => {
        const ledge = square(0, 103, 80);
        expect(roofsOf([...ROOM_FLOOR, ...ledge], CELL, { pins: [INSIDE], used: [[102, 81, 50]] }, []).size).toBe(0);
    });

    it("SA-37: ground over another floor's pin, or higher over one than a room is, is no roof", () => {
        expect(roofsOf([...ROOM_FLOOR, ...ROOF], CELL, { pins: [INSIDE], used: [] }, [40]).size).toBe(0);
        expect(roofsOf([...ROOM_FLOOR, ...ROOF], CELL, { pins: [INSIDE], used: [] }, [100]).size).toBe(ROOF.length);
        const high = square(0, 100, ROOM + 1);
        expect(roofsOf([...ROOM_FLOOR, ...high], CELL, { pins: [INSIDE], used: [] }, []).size).toBe(0);
    });

    it('SA-37: a pin past all the ground says nothing', () => {
        expect(roofsOf([...ROOM_FLOOR, ...ROOF], CELL, { pins: [[900, 0, 900], [55, -50, 55]], used: [[900, 0, 900], [55, -50, 55]] }, []).size).toBe(0);
    });
});
