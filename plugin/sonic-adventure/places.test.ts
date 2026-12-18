import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { getPlaceName, isRawStageId, SA_PLACES, SA_STAGES, stagePlaceId } from './places.js';

const registry = z
    .object({
        gameId: z.literal('sonic-adventure'),
        locations: z.record(z.object({ name: z.string() })),
    })
    .parse(
        JSON.parse(
            fs.readFileSync(
                new URL('../registry/games/sonic-adventure/manifest.json', import.meta.url),
                'utf8',
            ),
        ),
    );

describe('places', () => {
    it('SA-02: the registry lists exactly the places the pack reports, with their names', () =>
        expect(registry.locations).toEqual(
            Object.fromEntries([...SA_PLACES.values()].map(p => [p.id, { name: p.name }])),
        ));

    it('names every stage id the decomp has (0..42 but 11, 13 and 14), and no other', () => {
        expect([...SA_STAGES.keys()]).toEqual(
            Array.from({ length: 43 }, (_, i) => i).filter(i => ![11, 13, 14].includes(i)),
        );
        expect(getPlaceName(stagePlaceId(1))).toBe('Emerald Coast');
        expect(stagePlaceId(27)).toBe(stagePlaceId(26));
    });

    it('SA-04: names a stage number with no place by its number, rather than refuse it', () => {
        expect(stagePlaceId(14)).toBe('stage-14');
        expect(getPlaceName('stage-14')).toBe('stage 14');
        expect(stagePlaceId(-1)).toBe('stage--1');
        expect(getPlaceName('stage--1')).toBe('stage -1');
        expect(() => getPlaceName('nowhere')).toThrow(/no place nowhere/);
    });

    it("SA-04: no place's id reads as a stage number, so `stage-<n>` never names a place", () => {
        expect(isRawStageId('stage-14')).toBe(true);
        expect(isRawStageId('stage--1')).toBe(true);
        expect(isRawStageId('emerald-coast')).toBe(false);
        expect([...SA_PLACES.keys()].filter(isRawStageId)).toEqual([]);
    });
});
