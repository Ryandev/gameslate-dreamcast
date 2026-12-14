import { themeFromSeeds, type Catalogue, type GamePack, type GameState } from '@gameslate/sdk';
import { SA_PLACES } from './places.js';
import { SA_CHARACTERS, SA_GAME_ID } from './source.js';

const CHARACTER_NAMES: Readonly<Record<(typeof SA_CHARACTERS)[number], string>> = {
    sonic: 'Sonic',
    eggman: 'Dr. Eggman',
    tails: 'Tails',
    knuckles: 'Knuckles',
    tikal: 'Tikal',
    amy: 'Amy',
    'e-102': 'E-102 Gamma',
    big: 'Big',
};

const catalogue: Catalogue = {
    items: [],
    counters: [
        { id: 'rings', label: 'Rings' },
        { id: 'lives', label: 'Lives' },
        { id: 'time', label: 'Time', format: 'duration' },
        { id: 'score', label: 'Score' },
        { id: 'act', label: 'Act' },
    ],
    variants: SA_CHARACTERS.map(id => ({ id, label: CHARACTER_NAMES[id] })),
    flagSets: [],
    inventoryLayouts: [
        /* a stage's own values: outside a stage they don't apply */
        { kind: 'counters', id: 'hud', title: 'Stage', counters: ['rings', 'time'], hideMissing: true },
        /* untracked until a run shows them change (README, Untracked): shown as not tracked, so
         * no hideMissing; they join 'hud' when their groups join SA_TRACKED */
        { kind: 'counters', id: 'untracked', title: 'Lives & score', counters: ['lives', 'score'] },
    ],
    missions: [],
    collectibles: [],
    reference: [],
    chips: [],
    pinRules: [],
};

/** Where the player is, for the AI: the place and act, who, then what the HUD shows. */
export function describeState(state: GameState): string[] {
    const c = state.counters ?? {};
    const place = SA_PLACES.get(state.locationId);
    /* every id the source reports is a place's: a miss is a bug */
    if (!place) throw new Error(`sonic-adventure: no place ${state.locationId}`);
    const who = SA_CHARACTERS.find(id => id === state.variant);
    /* the source names only these: another is a bug */
    if (state.variant !== undefined && !who)
        throw new Error(`sonic-adventure: no character ${state.variant}`);
    return [
        c['act'] !== undefined ? `At ${place.name}, act ${c['act']}` : `At ${place.name}`,
        ...(who ? [`Playing as ${CHARACTER_NAMES[who]}`] : []),
        ...(c['rings'] !== undefined ? [`${c['rings']} rings`] : []),
        ...(c['lives'] !== undefined ? [`${c['lives']} lives`] : []),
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
