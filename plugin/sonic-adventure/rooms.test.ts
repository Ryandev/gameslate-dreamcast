import { describe, expect, it } from 'vitest';
import { hasLand, saRoomId } from './rooms.js';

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
