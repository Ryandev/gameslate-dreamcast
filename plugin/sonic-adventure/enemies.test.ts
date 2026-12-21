import { actorLabelToSlug } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { findEnemy, SA_ENEMIES } from './enemies.js';

describe('SA_ENEMIES', () => {
    it('names each enemy once, by a key of its own, with a tip that fits an actor note (400 characters)', () => {
        expect(new Set(SA_ENEMIES.map(e => actorLabelToSlug(e.name))).size).toBe(SA_ENEMIES.length);
        for (const e of SA_ENEMIES) expect(e.tip.length, e.name).toBeLessThanOrEqual(400);
    });

    it('gives each step to one enemy only', () => {
        const keys = SA_ENEMIES.flatMap(e => e.steps.map(s => `${s.stage ?? '*'}:${s.step}`));
        expect(new Set(keys).size).toBe(keys.length);
    });
});

describe('findEnemy', () => {
    it("finds a boot file's step in any stage", () => {
        expect(findEnemy(1, 0x8c0f3eaa)?.name).toBe('Rhinotank');
        expect(findEnemy(8, 0x8c0f3eaa)?.name).toBe('Rhinotank');
    });

    it("finds a module's step only in its own stage: another stage's module holds something else there", () => {
        expect(findEnemy(4, 0x0c90c160)?.name).toBe('Cop Speeder');
        expect(findEnemy(9, 0x0c90c160)).toBeUndefined();
    });

    it('finds nothing for a step no enemy has', () => {
        expect(findEnemy(1, 0x8c000123)).toBeUndefined();
    });
});
