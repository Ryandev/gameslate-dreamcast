import { ActorFiltersSchema, actorLabelToSlug, evaluate, type GameState } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { enemyFilters, findEnemy, SA_ENEMIES, SA_ENEMY_FILTERS } from './enemies.js';
import { fakeSaMemory, fakeSaRam, type FakeSaRam } from './fixtures/fake-ram.js';
import { saPack } from './pack.js';
import { readSaRaw, saState } from './source.js';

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

describe("the chips over Ref's Enemies (SA-34)", () => {
    const stateOf = (values: FakeSaRam): GameState => {
        const raw = readSaRaw(fakeSaMemory(fakeSaRam(values)));
        if (!raw) throw new Error('no read');
        return saState(raw, 1);
    };
    const [stages] = SA_ENEMY_FILTERS;
    const offered = (values: FakeSaRam) => {
        const state = stateOf(values);
        return (stages?.choices ?? []).filter(c => c.revealWhen && evaluate(c.revealWhen, state) === 'met').map(c => c.id);
    };
    const STATION_SQUARE = 26;

    it('SA-34: are the action stages, by their names, opening on the one the player is in, and the pack hands them to the list', () => {
        expect(ActorFiltersSchema.parse(saPack.catalogue.actorNotes?.reference?.filters)).toEqual(SA_ENEMY_FILTERS);
        expect(SA_ENEMY_FILTERS).toHaveLength(1);
        expect(stages).toMatchObject({ id: 'stage', label: 'Stage', startsOnHere: true });
        expect(stages?.choices.map(c => c.label)).toEqual([
            'Emerald Coast', 'Windy Valley', 'Twinkle Park', 'Speed Highway', 'Red Mountain', 'Sky Deck', 'Lost World', 'Ice Cap', 'Casinopolis', 'Final Egg', 'Hot Shelter',
        ]);
        expect(stages?.choices.find(c => c.label === 'Hot Shelter')?.locationId).toBe(stateOf({ stage: 12 }).locationId);
    });

    it('SA-34: offer a stage once the player is in it or any story has cleared it, and no other', () => {
        expect(offered({ stage: STATION_SQUARE })).toEqual([]);
        expect(offered({ stage: 8 })).toEqual(['ice-cap']);
        /* progress.h: FLAG_AMY_CLEAR's Twinkle Park 342, FLAG_BIG_CLEAR's Ice Cap 472, and a boss's, 176 */
        expect(offered({ stage: STATION_SQUARE, events: { 342: 1, 472: 1, 176: 1 } })).toEqual(['twinkle-park', 'ice-cap']);
        /* the menus: no save is read there */
        expect(offered({ gameMode: 11, events: { 342: 1 } })).toEqual([]);
    });

    it('SA-34: put an enemy under every action stage that places it, and under none for a field', () => {
        expect(enemyFilters([1, 12, 26])).toEqual({ filters: { stage: ['emerald-coast', 'hot-shelter'] } });
        expect(enemyFilters([26])).toEqual({});
    });
});
