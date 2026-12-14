import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { getStagePlace, SA_PLACES, SA_STAGES } from './places.js';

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
        expect(getStagePlace(1).name).toBe('Emerald Coast');
        expect(getStagePlace(27)).toEqual(getStagePlace(26));
        expect(() => getStagePlace(14)).toThrow(/stage 14 is no stage/);
    });
});
