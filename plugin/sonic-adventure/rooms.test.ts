import { describe, expect, it } from 'vitest';
import { actName, hasLand, saRoomId } from './rooms.js';

describe('rooms', () => {
    it.each([
        [1, 0, true],
        [1, 2, true],
        [1, 3, false],
        [36, 0, false],
        [26, 5, true],
        [26, -1, false],
        [26, 0.5, false],
        [99, 0, false],
    ])('SA-06: stage %i act %i has land: %s', (stage, act, has) => {
        expect(hasLand(stage, act)).toBe(has);
    });

    it('SA-06: gives each stage and act its own room', () => {
        expect(saRoomId(26, 0)).not.toBe(saRoomId(27, 0));
        expect(saRoomId(1, 7)).not.toBe(saRoomId(2, 0));
    });
});

describe('actName', () => {
    it.each([
        [1, 0, 'Act 1'],
        [35, 2, 'Act 3'],
        [33, 1, 'Area 2'],
        [29, 0, 'Outside, area 1'],
        [32, 5, 'Inside, area 6'],
    ])('names stage %i act %i %j', (stage, act, name) => {
        expect(actName(stage, act)).toBe(name);
    });
});
