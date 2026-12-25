import type { Condition, ReferenceSection } from '@gameslate/sdk';
import { eventFlag } from './pins.js';
import { FLAG_CLEAR_LAST, storyClearFlagOf, type SaStoryCharacter } from './progress.js';

/*
 * Ref's Bosses: who is fought, where and how, each named and pictured only once the save records
 * the fight won, in any story that fights it, as a boss's name tells what's ahead (SA-30). The
 * flag is the one its stage's clear sets (src/stage/stage.h's numbers; progress.ts); Gamma's three
 * brothers are fought at the end of an action stage, so that stage's clear is theirs. The last one's
 * is the last story's own. Who fights whom is the decomp's story tables (progress/story.c); the text
 * is our own words, checked with `gameslate-plugin overlap`. No entry names another's boss.
 */

export interface SaBoss {
    readonly id: string;
    readonly title: string;
    /** its name alone, where the title says more */
    readonly name?: string;
    readonly summary: string;
    readonly where: string;
    /** the stage it's fought in, and the stories that fight it there */
    readonly stage: number;
    readonly stories: readonly SaStoryCharacter[] | 'last';
}

export const SA_BOSSES: readonly SaBoss[] = [
    {
        id: 'chaos-0',
        title: 'Chaos 0',
        summary: 'All water but for the brain in its head: that’s your target. When it sinks into a puddle, move off and wait for it to stand up again.',
        where: 'Station Square, by night, in Sonic’s story.',
        stage: 15,
        stories: ['sonic'],
    },
    {
        id: 'egg-hornet',
        title: 'Egg Hornet',
        summary: 'Outrun its missiles, then lure it into a dive. Once it’s dug into the ground, go for the cockpit.',
        where: 'Mystic Ruins, below Tails’ workshop, in Sonic’s and Tails’ stories.',
        stage: 20,
        stories: ['sonic', 'tails'],
    },
    {
        id: 'chaos-2',
        title: 'Chaos 2',
        summary: 'It rolls up and bounces, or spreads out flat across the floor: glide clear of both, and strike as it stops to attack.',
        where: 'Station Square’s hotel, in Knuckles’ story.',
        stage: 16,
        stories: ['knuckles'],
    },
    {
        id: 'chaos-4',
        title: 'Chaos 4',
        summary: 'It swims under the lily pads and sends waves across them. Keep moving from pad to pad, and hit its head when it comes up to look.',
        where: 'Mystic Ruins, on the marsh, in Sonic’s, Tails’ and Knuckles’ stories.',
        stage: 17,
        stories: ['sonic', 'tails', 'knuckles'],
    },
    {
        id: 'egg-walker',
        title: 'Egg Walker',
        summary: 'Four legs that stamp, and flames and bombs from above. Hit a foot to bring it down, then the cockpit before it’s up.',
        where: 'Station Square’s streets, in Tails’ story.',
        stage: 21,
        stories: ['tails'],
    },
    {
        id: 'chaos-6',
        title: 'Chaos 6',
        summary: 'Knock down one of the freezing satellites and feed it to the monster: it sets solid, and can be hurt. Big’s fight is different: he only has to hook Froggy.',
        where: 'The Egg Carrier’s deck, in Sonic’s, Knuckles’ and Big’s stories.',
        stage: 18,
        stories: ['sonic', 'knuckles', 'big'],
    },
    {
        id: 'egg-viper',
        title: 'Egg Viper',
        summary: 'Stay off the line its lasers sweep, then climb its tail to the cockpit when it hangs close by. Later it strikes with spiked discs: let one land and ride its top up.',
        where: 'Dr. Eggman’s base in Mystic Ruins, after Final Egg, in Sonic’s story.',
        stage: 22,
        stories: ['sonic'],
    },
    {
        id: 'zero',
        /* People names ZERO from the start: only this fight is held back */
        title: 'ZERO, the last fight',
        name: 'ZERO',
        summary: 'The light strung between the posts is what stuns it; your hammer only counts while it’s down and open. Jump the wave it makes when it lands.',
        where: 'The Egg Carrier’s deck, in Amy’s story.',
        stage: 23,
        stories: ['amy'],
    },
    {
        id: 'e-101-beta',
        title: 'E-101 Beta',
        summary: 'It fights as Gamma does, with missiles and a jet. Its missiles stay in the air a long while, so shoot them down rather than wait them out.',
        where: 'Dr. Eggman’s base in Mystic Ruins, in Gamma’s story.',
        stage: 24,
        stories: ['e-102'],
    },
    {
        id: 'e-103-delta',
        title: 'E-103 Delta',
        summary: 'A blue twin of Gamma. Its missiles burn out in half the time Beta’s took: lead them away, then turn your laser on it.',
        where: 'The end of Windy Valley, in Gamma’s story.',
        stage: 2,
        stories: ['e-102'],
    },
    {
        id: 'e-104-epsilon',
        title: 'E-104 Epsilon',
        summary: 'It keeps up to three missiles in the air, and springs away when you walk up to it. Sweep your laser over the lot, robot included, before you let go.',
        where: 'Red Mountain, at its far end, in Gamma’s story.',
        stage: 5,
        stories: ['e-102'],
    },
    {
        id: 'e-105-zeta',
        title: 'E-105 Zeta',
        summary: 'Built into a pillar, with eight launchers round it. Circle it without stopping and blow them off, one after another.',
        where: 'The end of Hot Shelter, in Gamma’s story.',
        stage: 12,
        stories: ['e-102'],
    },
    {
        id: 'e-101-mk-ii',
        title: 'E-101 Mk. II',
        summary: 'While it hovers it swats your shots aside. Let it dash past: only as the dash runs out does a hit count.',
        where: 'The Egg Carrier’s deck, in Gamma’s story.',
        stage: 25,
        stories: ['e-102'],
    },
    {
        id: 'perfect-chaos',
        title: 'Perfect Chaos',
        summary: 'Speed is the weapon: build up a full run across the water, straight into it. Your rings drain all the while, so pick up more on the way.',
        where: 'Station Square, under water, in the last story.',
        stage: 19,
        stories: 'last',
    },
];

/** The boss fought in a stage: one a stage (bosses.test.ts). */
export const bossInStage = (stage: number): SaBoss | undefined => SA_BOSSES.find(b => b.stage === stage);
export const bossName = (b: SaBoss): string => b.name ?? b.title;

/** A boss's picture (tools/pictures.ts). */
export const bossPictureId = (b: SaBoss): string => `boss-${b.id}`;

/** When a boss is named: its fight won in any of the stories that have it. */
export function bossGate({ stage, stories }: SaBoss): Condition {
    if (stories === 'last') return eventFlag(FLAG_CLEAR_LAST);
    return { any: stories.map(c => eventFlag(storyClearFlagOf(c, stage))) };
}

export const SA_BOSSES_SECTION: ReferenceSection = {
    id: 'bosses',
    title: 'Bosses',
    intro: 'Each is named once you’ve beaten it. To see them all, set Settings → Spoilers to Everything.',
    entries: SA_BOSSES.map(b => ({
        id: `boss_${b.id}`,
        title: b.title,
        icon: bossPictureId(b),
        summary: b.summary,
        where: b.where,
        revealWhen: bossGate(b),
    })),
};
