import { headIconId, upgradeIconId } from './icons.js';
import type { Catalogue, CatalogueItem as Item, CatalogueMission as Mission, CollectibleEntry, Condition } from '@mabelguide/sdk';
import { emblemBit, eventFlag, FIELD_EMBLEM_PICKUPS, FIELD_FIRST_EMBLEMS, SA_UPGRADES, type SaArea } from './pins.js';
import { getPlaceName, stagePlaceId } from './places.js';
import {
    emblemStages,
    FLAG_ALL_CLEAR,
    FLAG_CLEAR_LAST,
    gradeGoal,
    playableFlag,
    SA_GRADES,
    SA_MINIGAME_EMBLEMS,
    SA_RACE_EMBLEMS,
    SA_STORY_EMBLEMS,
    SA_STORY_CHARACTERS,
    storyClearFlagOf,
    storyStages,
    characterItemId,
    upgradeItemId,
    storyClearFlag,
    stageEmblem,
    stageMissionId,
    gradeStepText,
    stageStepId,
    type SaGrade,
    type SaStoryCharacter,
} from './progress.js';
import { CHARACTER_NAMES, type SaCharacter } from './source.js';

/*
 * The Missions and Inventory panels: each story and the stages it records cleared, each action
 * stage's A, B and C emblems for each character, and every emblem as one checklist (the
 * Emblems counter's), from the save's emblem bits and the event flags (progress.ts).
 */

const STAGE_ALIFE_RACE = 42;
const nameOf = (stage: number): string => getPlaceName(stagePlaceId(stage));
/* "Knuckles' story", "Sonic's story" */
const possessive = (c: SaCharacter): string => (CHARACTER_NAMES[c].endsWith('s') ? `${CHARACTER_NAMES[c]}'` : `${CHARACTER_NAMES[c]}'s`);
/* the fields' emblems: a field, how the Where line names it, its first (pins.ts, as the pins take them) */
const FIELDS: ReadonlyArray<readonly [string, string, number]> = [
    ['Station Square', 'Station Square', FIELD_FIRST_EMBLEMS.stationSquare],
    ['Egg Carrier', 'the Egg Carrier', FIELD_FIRST_EMBLEMS.eggCarrier],
    ['Mystic Ruins', 'Mystic Ruins', FIELD_FIRST_EMBLEMS.mysticRuins],
];
export const EMBLEM_TOTAL = 130;
/** Grades in the order a run wins them. */
const GRADES_EASIEST_FIRST = [...SA_GRADES].reverse();
const emblemsGroup = (c: SaStoryCharacter): string => `${possessive(c)} emblems`;
const emblemName = (place: string, grade: SaGrade): string => `${place}, ${grade}`;
/* "Clear the stage." as "clear the stage.", after "As Sonic in Emerald Coast: " */
const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);
const AREA_NAMES: Readonly<Record<SaArea, string>> = {
    'station-square': 'Station Square',
    'egg-carrier': 'the Egg Carrier',
    'mystic-ruins': 'Mystic Ruins',
    other: 'a stage',
};

function storyMission(c: SaStoryCharacter): Mission {
    const playable = eventFlag(playableFlag(c));
    return {
        id: `story-${c}`,
        title: `${possessive(c)} story`,
        group: 'main',
        section: 'Stories',
        done: eventFlag(storyClearFlag(c)),
        /* no revealWhen: the six are on the box and the game's own character select, and a
         * stage mission of theirs names the same places Sonic's do */
        availableWhen: playable,
        steps: storyStages(c).map(stage => ({ id: `${c}-clear-${stage}`, label: nameOf(stage), done: eventFlag(storyClearFlagOf(c, stage)) })),
    };
}

const LAST_STORY_MISSION: Mission = {
    id: 'story-last',
    title: 'The last story',
    group: 'main',
    section: 'Stories',
    done: eventFlag(FLAG_CLEAR_LAST),
    availableWhen: eventFlag(FLAG_ALL_CLEAR),
    revealWhen: eventFlag(FLAG_ALL_CLEAR),
};

function stageMissions(c: SaStoryCharacter): Mission[] {
    return emblemStages(c).map(stage => {
        const bit = (grade: SaGrade) => emblemBit(stageEmblem(c, stage, grade));
        return {
            id: stageMissionId(c, stage),
            title: nameOf(stage),
            group: 'side',
            section: emblemsGroup(c),
            done: { all: SA_GRADES.map(bit) },
            /* no revealWhen: a stage's name gives nothing away, and Sonic's missions name every
             * stage another character's do (the catalogue check refuses a gated title shown
             * ungated elsewhere) */
            availableWhen: eventFlag(playableFlag(c)),
            steps: GRADES_EASIEST_FIRST.map(grade => ({
                id: stageStepId(c, stage, grade),
                /* the A time is the disc's: the cog's build labels the A step with it (tools/targets.ts) */
                label: gradeStepText(grade, gradeGoal(c, grade)),
                done: bit(grade),
            })),
        };
    });
}

export const SA_MISSIONS: Mission[] = [
    ...SA_STORY_CHARACTERS.map(storyMission),
    LAST_STORY_MISSION,
    ...SA_STORY_CHARACTERS.flatMap(stageMissions),
];

/* the note once, on the first section (a section listed here needs a note) */
export const SA_MISSION_SECTIONS: NonNullable<Catalogue['missionSections']> = [
    { section: emblemsGroup('sonic'), note: 'Each clear wins one emblem: C first, then B, then A.' },
];

interface EntryOf {
    id: string;
    name: string;
    group: string;
    n: number;
    where?: string;
    /** named only once this holds (the last story's, once the six have ended) */
    reveal?: Condition;
}
const entry = ({ id, name, group, n, where, reveal }: EntryOf): CollectibleEntry => ({
    id,
    name,
    locationName: group,
    collectedBy: emblemBit(n),
    ...(where ? { where } : {}),
    ...(reveal ? { revealWhen: reveal } : {}),
});

/** Every emblem, 130, each by its bit. */
export function emblemEntries(): CollectibleEntry[] {
    const action = SA_STORY_CHARACTERS.flatMap(c =>
        emblemStages(c).flatMap(stage =>
            GRADES_EASIEST_FIRST.map(grade =>
                entry({
                    id: stageStepId(c, stage, grade),
                    name: emblemName(nameOf(stage), grade),
                    group: emblemsGroup(c),
                    n: stageEmblem(c, stage, grade),
                    where: `As ${CHARACTER_NAMES[c]} in ${nameOf(stage)}: ${lowerFirst(gradeGoal(c, grade))}`,
                }),
            ),
        ),
    );
    const minigames = SA_MINIGAME_EMBLEMS.flatMap(([stage, a, b]) => [
        entry({ id: `emblem-mini-${stage}-B`, name: emblemName(nameOf(stage), 'B'), group: 'Mini-games', n: b }),
        entry({ id: `emblem-mini-${stage}-A`, name: emblemName(nameOf(stage), 'A'), group: 'Mini-games', n: a }),
    ]);
    const race = SA_RACE_EMBLEMS.map((n, k) => entry({ id: `emblem-race-${k + 1}`, name: `${nameOf(STAGE_ALIFE_RACE)} ${k + 1}`, group: 'Chao Race', n }));
    const stories = [
        ...SA_STORY_CHARACTERS.map(c =>
            entry({ id: `emblem-story-${c}`, name: `${possessive(c)} story`, group: 'Stories', n: SA_STORY_EMBLEMS[c], where: 'Given as the story ends.' }),
        ),
        entry({ id: 'emblem-story-last', name: 'The last story', group: 'Stories', n: SA_STORY_EMBLEMS.last, where: 'Given as the story ends.', reveal: eventFlag(FLAG_ALL_CLEAR) }),
    ];
    const fields = FIELDS.flatMap(([field, inField, first]) =>
        [...Array(FIELD_EMBLEM_PICKUPS).keys()].map(i =>
            entry({ id: `emblem-field-${first + i}`, name: `${field} emblem ${i + 1}`, group: 'Fields', n: first + i, where: `Lying in ${inField}: the Map's Field emblems show where.` }),
        ),
    );
    return [...action, ...minigames, ...race, ...stories, ...fields];
}

/** The upgrades and the characters, as Inventory's items: held as the event flags say. */
export const SA_ITEMS: Item[] = [
    /* each character's picture the face the HUD draws beside their lives (icons.ts) */
    ...SA_STORY_CHARACTERS.map(c => ({ id: characterItemId(c), label: CHARACTER_NAMES[c], icon: headIconId(c), category: 'characters' })),
    ...SA_UPGRADES.map(u => ({
        id: upgradeItemId(u.name),
        label: u.name,
        icon: upgradeIconId(u.name),
        category: 'upgrades',
        source: `For ${CHARACTER_NAMES[u.character]}, ${u.won ?? `found in ${AREA_NAMES[u.area]}`}.`,
    })),
];
