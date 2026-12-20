import { themeFromSeeds, type Catalogue, type GamePack, type GameState } from '@gameslate/sdk';
import { EMBLEM_SET, EVENT_SET, SA_PIN_CATEGORIES } from './pins.js';
import { getPlaceName } from './places.js';
import { CHARACTER_NAMES, SA_CHARACTERS, SA_GAME_ID } from './source.js';

const catalogue: Catalogue = {
    items: [],
    counters: [
        { id: 'rings', label: 'Rings' },
        { id: 'lives', label: 'Lives' },
        { id: 'time', label: 'Time', format: 'duration' },
        { id: 'score', label: 'Score' },
        { id: 'act', label: 'Act' },
        /* only a character number the game has no character for (source.ts, findSaCharacter) */
        { id: 'character', label: 'Character' },
    ],
    variants: SA_CHARACTERS.map(id => ({ id, label: CHARACTER_NAMES[id] })),
    flagSets: [EMBLEM_SET, EVENT_SET],
    inventoryLayouts: [
        /* a stage's own values: outside a stage they don't apply */
        {
            kind: 'counters',
            id: 'hud',
            title: 'Stage',
            counters: ['rings', 'lives', 'time', 'score'],
            hideMissing: true,
        },
    ],
    missions: [],
    collectibles: [],
    reference: [],
    chips: [],
    pinRules: [],
    /* the map's pins from each act's set files (tools/pins.ts) */
    pinCategories: SA_PIN_CATEGORIES.map(c => ({ ...c })),
};

/** Where the player is, for the AI: the place and act, who, then what the HUD shows. */
export function describeState(state: GameState): string[] {
    const c = state.counters ?? {};
    const place = getPlaceName(state.locationId);
    const who = SA_CHARACTERS.find(id => id === state.variant);
    /* the source names only these: another is a bug */
    if (state.variant !== undefined && !who)
        throw new Error(`sonic-adventure: no character ${state.variant}`);
    return [
        c['act'] !== undefined ? `At ${place}, act ${c['act']}` : `At ${place}`,
        ...(who ? [`Playing as ${CHARACTER_NAMES[who]}`] : []),
        ...(c['character'] !== undefined ? [`Playing as character #${c['character']}`] : []),
        ...(c['rings'] !== undefined ? [`${c['rings']} rings`] : []),
        ...(c['lives'] !== undefined ? [`${c['lives']} lives`] : []),
        ...(c['score'] !== undefined ? [`Score ${c['score']}`] : []),
    ];
}

export const saPack: GamePack = {
    id: SA_GAME_ID,
    title: 'Sonic Adventure',
    /* not measured: no map shows positions yet (README, Limitations) */
    world: { unitsPerMeter: 1 },
    /* sampled from the attract run's screens (2026-12-14): Speed Highway's night sky, the
     * title logo's sky blue, Ice Cap's snow */
    theme: themeFromSeeds({ base: '#0c0c24', accent: '#6c9ccc', page: ['#e4e4fc', '#cce4fc'] }),
    catalogue,
    describeState,
};
