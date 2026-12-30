import { noLabelsContext, themeFromSeeds, type Catalogue, type GamePack, type GameState, type PackViewContext } from '@mabelguide/sdk';
import { ENEMIES_NOTES_FILE, SA_ENEMY_FILTERS } from './enemies.js';
import { emblemFacts } from './facts.js';
import { EMBLEM_SET, EVENT_SET, SA_PIN_CATEGORIES } from './pins.js';
import { EMBLEM_TOTAL, emblemEntries, SA_ITEMS, SA_MISSION_SECTIONS, SA_MISSIONS } from './missions.js';
import { getPlaceName } from './places.js';
import { characterItemId, SA_STORY_CHARACTERS, upgradeItemId } from './progress.js';
import { SA_UPGRADES } from './pins.js';
import { CHARACTER_NAMES, livesCounterId, SA_CHARACTERS, SA_GAME_ID } from './source.js';
import { playedCounter, SA_STORIES, toldCounter } from './story.js';
import { SA_WALKTHROUGH } from './walkthrough.js';
import { headIconId, SA_EMBLEM_ICON, SA_RING_ICON, upgradeIconId } from './icons.js';
import { SA_MANUAL } from './manual.js';

/* the chat's chips: in play (a character is read), the next emblem here; and what the played
 * character has to do, each chip offered only to its own character */
const SA_CHIPS: Catalogue['chips'] = [
    {
        id: 'next-emblem',
        label: 'Next emblem here?',
        prompt: 'Which emblem can I win next here, and what does it ask of me?',
        when: { any: SA_STORY_CHARACTERS.map(variant => ({ variant })) },
    },
    ...SA_STORY_CHARACTERS.map(c => ({
        id: `needs-${c}`,
        label: `What does ${CHARACTER_NAMES[c]} need here?`,
        prompt: `I'm playing as ${CHARACTER_NAMES[c]}. What is my goal here, and how do I reach it?`,
        when: { variant: c },
    })),
];

const catalogue: Catalogue = {
    items: SA_ITEMS,
    counters: [
        /* the HUD's ring, and beside the lives the played character's face (icons.ts): a lives
         * counter for each character, plain `lives` when the character isn't known */
        { id: 'rings', label: 'Rings', icon: SA_RING_ICON },
        { id: 'lives', label: 'Lives' },
        ...SA_CHARACTERS.map(c => ({ id: livesCounterId(c), label: 'Lives', icon: headIconId(c) })),
        { id: 'time', label: 'Time', format: 'duration' },
        { id: 'score', label: 'Score' },
        /* a boss's bar, in its own units, while the game shows it */
        { id: 'boss-health', label: 'Boss health', max: 'boss-health-full', amount: true },
        { id: 'boss-health-full', label: 'Boss health, full' },
        { id: 'act', label: 'Act' },
        /* only a character number the game has no character for (source.ts, findSaCharacter) */
        { id: 'character', label: 'Character' },
        /* the save's emblems, every bit as the game counts them */
        { id: 'emblems', label: 'Emblems', max: EMBLEM_TOTAL, icon: SA_EMBLEM_ICON },
        /* how far each story has been told, for Next (story.ts): no panel lists them */
        ...SA_STORIES.flatMap(s => [toldCounter(s), playedCounter(s)]).map(id => ({ id, label: 'Story' })),
    ],
    variants: SA_CHARACTERS.map(id => ({ id, label: CHARACTER_NAMES[id] })),
    flagSets: [EMBLEM_SET, EVENT_SET],
    inventoryLayouts: [
        /* a stage's own values: outside a stage they don't apply */
        {
            kind: 'counters',
            id: 'hud',
            title: 'Stage',
            counters: ['boss-health', 'rings', 'lives', ...SA_CHARACTERS.map(livesCounterId), 'time', 'score'],
            hideMissing: true,
        },
        { kind: 'counters', id: 'progress', title: 'Progress', counters: ['emblems'] },
        { kind: 'slotGrid', id: 'characters', title: 'Characters', columns: 3, slots: SA_STORY_CHARACTERS.map(characterItemId) },
        { kind: 'slotGrid', id: 'upgrades', title: 'Upgrades', columns: 3, slots: SA_UPGRADES.map(u => upgradeItemId(u.name)) },
    ],
    missions: SA_MISSIONS,
    missionSections: SA_MISSION_SECTIONS,
    walkthrough: SA_WALKTHROUGH,
    collectibles: [{ id: 'emblems', title: 'Emblems', noun: 'Emblem', counter: 'emblems', entries: emblemEntries() }],
    /* the manual: backstory, the story so far, people, how to play (manual.ts; manual.test.ts holds it) */
    reference: SA_MANUAL,
    chips: SA_CHIPS,
    /* Ref's Enemies: the enemies the player's own disc places, each with where it's met
     * (tools/bestiary.ts). The game keeps no record of enemies met, so none has a seenWhen */
    actorNotes: {
        file: ENEMIES_NOTES_FILE,
        reference: {
            id: 'enemies',
            title: 'Enemies',
            intro: "Where each enemy turns up. To see their names, set Settings → Spoilers to Everything.",
            filters: SA_ENEMY_FILTERS,
        },
    },
    /* an emblem's and an upgrade's pin drawn as its picture */
    pinRules: [
        { id: 'emblem', match: { label: 'Emblem' }, icon: SA_EMBLEM_ICON },
        ...SA_UPGRADES.map(u => ({ id: upgradeItemId(u.name), match: { label: u.name }, icon: upgradeIconId(u.name) })),
    ],
    /* the map's pins from each act's set files (tools/pins.ts) */
    pinCategories: SA_PIN_CATEGORIES.map(c => ({ ...c })),
};

/** Where the player is, for the AI: the place and act, who, what the HUD shows, then the
 * emblems here (facts.ts), each step as Missions shows it (the A step with the target time the
 * cog's build labelled it with). The core always passes the context; a test may not. */
export function describeState(state: GameState, context: PackViewContext = noLabelsContext(catalogue)): string[] {
    const c = state.counters ?? {};
    const place = getPlaceName(state.locationId);
    const who = SA_CHARACTERS.find(id => id === state.variant);
    /* the source names only these: another is a bug */
    if (state.variant !== undefined && !who)
        throw new Error(`sonic-adventure: no character ${state.variant}`);
    const lives = c[livesCounterId(who)];
    return [
        c['act'] !== undefined ? `At ${place}, act ${c['act']}` : `At ${place}`,
        ...(who ? [`Playing as ${CHARACTER_NAMES[who]}`] : []),
        ...(c['character'] !== undefined ? [`Playing as character #${c['character']}`] : []),
        ...(c['rings'] !== undefined ? [`${c['rings']} rings`] : []),
        ...(lives !== undefined ? [`${lives} lives`] : []),
        ...(c['score'] !== undefined ? [`Score ${c['score']}`] : []),
        ...(c['boss-health'] !== undefined ? [`The boss has ${c['boss-health']} of ${c['boss-health-full']} health left`] : []),
        ...emblemFacts(state, place, context),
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
