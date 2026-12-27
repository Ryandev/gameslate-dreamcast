import { expect, it } from 'vitest';
import { worthDrawing } from './act.js';

const floor = (painted: number, ground: number) => ({ stats: { painted, ground, past: 0, sea: 0, mean: 0 } });

it.each([
    ['all its ground', floor(100, 100), true],
    ['exactly half', floor(50, 100), true],
    ['just under half', floor(49, 100), false],
])('SA-36: a map drawn on %s', (_, picture, drawn) => expect(worthDrawing(picture)).toBe(drawn));
