import { describe, expect, it } from 'vitest';
import { exitOf } from './exits.js';
import type { SetEntry } from './sets.js';

const entry = (ang: SetEntry['ang'], sclX = 0): SetEntry => ({ kind: 0, ang, pos: [0, 0, 0], scl: [sclX, 0, 0] });
const SQUARE_CHANGE = 0x0c90c3e2;
const OUTSIDE_CHANGE = 0x0c923b80;
const INSIDE_CHANGE = 0x0c921ae0;
const RUINS_CHANGE = 0x0c910cc0;
const RUINS_TRUCK = 0x0c907a80;
const PAST_CHANGE = 0x0c9010c0;

describe('exitOf', () => {
    it.each([
        ["Station Square's way to a stage, for who plays it", 26, SQUARE_CHANGE, entry([0, 0, 0x0100]), 'To Emerald Coast', ['sonic', 'e-102', 'big']],
        ['a stage three stories play, by any of its field\'s stage numbers', 28, SQUARE_CHANGE, entry([0, 0, 0x0402]), 'To Speed Highway', ['sonic', 'tails', 'knuckles']],
        ['another area of the field, its entrance left out of the name', 26, SQUARE_CHANGE, entry([0, 0, 0x1a34]), 'To area 5', undefined],
        ['the kart track, anyone\'s', 26, SQUARE_CHANGE, entry([0, 0, 0x2300]), 'To Twinkle Circuit', undefined],
        ["the Egg Carrier's deck to Sky Deck", 29, OUTSIDE_CHANGE, entry([0x100, 0, 0]), 'To Sky Deck', ['sonic', 'tails', 'knuckles']],
        ['its deck to another', 29, OUTSIDE_CHANGE, entry([5, 0, 0]), 'To outside, area 6', undefined],
        ['its inside to Hot Shelter', 32, INSIDE_CHANGE, entry([0x200, 0, 0]), 'To Hot Shelter', ['amy', 'e-102', 'big']],
        ['its inside to another room', 32, INSIDE_CHANGE, entry([0x35, 0, 0]), 'To inside, area 6', undefined],
        ["the Final Egg's own way for E-102", 33, RUINS_CHANGE, entry([2, 0, 0]), 'To Final Egg', ['e-102']],
        ["Lost World, Knuckles' way", 33, RUINS_CHANGE, entry([7, 0, 0]), 'To Lost World', ['knuckles']],
        ['the mine cart to the jungle', 33, RUINS_TRUCK, entry([0, 0, 0], 0.9), 'To area 3', undefined],
        ['the mine cart to the garden', 33, RUINS_TRUCK, entry([0, 0, 0], 1), 'To Mystic Ruins Chao Garden', undefined],
        ['the mine cart past its last track', 33, RUINS_TRUCK, entry([0, 0, 0], 13), 'To area 1', undefined],
        ['the Past', 34, PAST_CHANGE, entry([0, 0, 0]), 'To area 2', undefined],
    ])('SA-25: %s', (_, stage, step, e, label, shownTo) => {
        const exit = exitOf(stage, step, e);
        expect(exit?.label).toBe(label);
        expect(exit?.shownTo).toEqual(shownTo);
    });

    it.each([
        ['stage 0, which goes nowhere', 26, SQUARE_CHANGE, entry([0, 0, 0x0002])],
        ['a deck the ship has not', 29, OUTSIDE_CHANGE, entry([6, 0, 0])],
        ['a room the ship has not', 32, INSIDE_CHANGE, entry([0x2f, 0, 0])],
        ["a way past Mystic Ruins' list", 33, RUINS_CHANGE, entry([9, 0, 0])],
        ["another field's step", 33, SQUARE_CHANGE, entry([0, 0, 0x0100])],
        ['a stage with no ways out', 1, SQUARE_CHANGE, entry([0, 0, 0x0100])],
    ])('SA-25: no way out for %s', (_, stage, step, e) => {
        expect(exitOf(stage, step, e)).toBeUndefined();
    });
});
