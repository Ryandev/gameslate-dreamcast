import { createEvaluationContext, evaluate, referenceFound, spoilerView, type GameState, type ReferenceEntry } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { SA_GAME_MODES as M } from './addresses.js';
import { bossInStage, bossName, SA_BOSSES, SA_BOSSES_SECTION } from './bosses.js';
import { SA_ENEMIES } from './enemies.js';
import { SA_TRACKED } from './evidence.js';
import { fakeSaMemory, fakeSaRam } from './fixtures/fake-ram.js';
import { saPack } from './pack.js';
import { SA_STAGES } from './places.js';
import { SA_STORY_CLEARS } from './progress.js';
import { readSaRaw, saState } from './source.js';

const cat = saPack.catalogue;
const entries = SA_BOSSES_SECTION.entries;

/* each boss and the event flags that name it: the test's own copy, from the decomp's
 * progress.h and progress.c (FLAG_<character>_CLEAR_<stage>, FLAG_CLEAR_LAST) */
const FLAGS: Readonly<Record<string, readonly number[]>> = {
    'boss_chaos-0': [176],
    'boss_egg-hornet': [179, 233],
    'boss_chaos-2': [291],
    'boss_chaos-4': [177, 231, 293],
    'boss_egg-walker': [232],
    'boss_chaos-6': [178, 292, 473],
    'boss_egg-viper': [180],
    boss_zero: [345],
    'boss_e-101-beta': [416],
    'boss_e-103-delta': [412],
    'boss_e-104-epsilon': [413],
    'boss_e-105-zeta': [414],
    'boss_e-101-mk-ii': [417],
    'boss_perfect-chaos': [78],
};

/* a save as the live pack reads it, in Station Square's field, with these event flags set */
function saveWith(flags: readonly number[], gameMode: number = M.FIELD): GameState {
    const raw = readSaRaw(fakeSaMemory(fakeSaRam({ gameMode, stage: 26, events: Object.fromEntries(flags.map(f => [f, 1])) })));
    if (!raw) throw new Error('expected a raw read');
    return saState(raw, 0, SA_TRACKED);
}
const reveal = (e: ReferenceEntry, s: GameState) => e.revealWhen && evaluate(e.revealWhen, s, createEvaluationContext(cat, s));
const named = (s: GameState) => entries.filter(e => reveal(e, s) === 'met').map(e => e.id);

describe("SA-30: Ref's Bosses", () => {
    it('SA-30: lists every boss the game fights, each with a tip, where it is fought and who fights it', () => {
        expect(cat.reference.find(s => s.id === 'bosses')).toEqual(SA_BOSSES_SECTION);
        expect(entries.map(e => e.id).sort()).toEqual(Object.keys(FLAGS).sort());
        for (const e of entries) {
            expect(e.summary, e.id).toBeTruthy();
            expect(e.where, e.id).toMatch(/ in .*(Sonic’s|Tails’|Knuckles’|Amy’s|Gamma’s|Big’s|the last) stor(y|ies)\.$/);
        }
        /* every stage of the game's named as a boss's is some entry's: 15 (Chaos 0) to 25 (E-101R) */
        const bossStages = [...SA_STAGES.keys()].filter(s => s >= 15 && s <= 25);
        expect(bossStages.filter(s => !SA_BOSSES.some(b => b.stage === s))).toEqual([]);
    });

    it('SA-33: gives a stage one boss at most, each by the name its title starts with', () => {
        expect(new Set(SA_BOSSES.map(b => b.stage)).size).toBe(SA_BOSSES.length);
        for (const b of SA_BOSSES) expect(bossInStage(b.stage)).toBe(b);
        expect(SA_BOSSES.filter(b => bossName(b) !== b.title).map(b => [b.title, bossName(b)])).toEqual([['ZERO, the last fight', 'ZERO']]);
    });

    it('SA-30: names each boss once any story that fights it has beaten it, and no other', () => {
        expect(named(saveWith([]))).toEqual([]);
        for (const [id, flags] of Object.entries(FLAGS)) for (const f of flags) expect(named(saveWith([f])), `${id} by flag ${f}`).toEqual([id]);
    });

    it("SA-30: says in Where each story whose flag names it, and only those", () => {
        const names = { sonic: 'Sonic’s', tails: 'Tails’ and|Tails’ stor', knuckles: 'Knuckles’', amy: 'Amy’s', 'e-102': 'Gamma’s', big: 'Big’s' } as const;
        for (const b of SA_BOSSES.filter(x => x.stories !== 'last')) {
            const told = (b.where.split(/, in (?=[^,]*(?:,[^,]*)*stor)/).at(-1) ?? '');
            const who = Object.entries(names).filter(([, name]) => new RegExp(name).test(told)).map(([c]) => c);
            expect(who.sort(), b.id).toEqual([...(b.stories === 'last' ? [] : b.stories)].sort());
        }
        /* and every story the save records beating it */
        const recorded = (stage: number) => Object.entries(SA_STORY_CLEARS).filter(([, list]) => list.some(([s]) => s === stage)).map(([c]) => c);
        for (const b of SA_BOSSES.filter(x => x.stage >= 15 && x.stories !== 'last')) expect([...b.stories].sort(), b.id).toEqual(recorded(b.stage).sort());
    });

    it('SA-30: an unbeaten boss is "?" at the middle spoiler level and told at Everything; in the menus none is named', () => {
        const view = (level: 'found' | 'left' | 'all', e: ReferenceEntry, s: GameState) => {
            const ctx = createEvaluationContext(cat, s);
            return spoilerView(level, { found: referenceFound(e, s, ctx), safe: e.revealWhen && evaluate(e.revealWhen, s, ctx), kind: 'title' });
        };
        for (const e of entries) {
            const flag = FLAGS[e.id]?.[0] ?? -1;
            expect(view('all', e, saveWith([])), e.id).toBe('shown');
            expect(view('left', e, saveWith([])), e.id).not.toBe('shown');
            expect(view('left', e, saveWith([flag])), e.id).toBe('shown');
            expect(reveal(e, saveWith([flag], M.TITLE)), e.id).toBe('unknown');
        }
    });

    it("SA-30: no entry names another boss, and nothing else in the pack's Ref, Missions, chips or enemies names one the save hides", () => {
        const own = (title: string) => title.replace(/, the last fight$/, '');
        const textOf = (e: ReferenceEntry) => [e.title, e.summary ?? '', e.where ?? '', ...(e.notes ?? [])].join(' ');
        for (const e of entries) for (const other of entries) if (other !== e) expect(textOf(e).includes(own(other.title)), `${e.id} names ${other.title}`).toBe(false);
        /* ZERO is in People from the start, Beta, Delta, Epsilon and Zeta in Gamma's story: the names
         * the pack holds back are the rest */
        const heldBack = /Chaos [0246]|Perfect Chaos|Egg (Hornet|Walker|Viper)|Mk\. ?II/;
        const rest = [
            SA_BOSSES_SECTION.title,
            SA_BOSSES_SECTION.intro ?? '',
            ...cat.reference.filter(s => s.id !== 'bosses').flatMap(s => s.entries.map(textOf)),
            ...cat.missions.flatMap(m => [m.title, ...(m.steps ?? []).map(s => s.label)]),
            ...(cat.chips ?? []).flatMap(c => [c.label, c.prompt]),
            ...SA_ENEMIES.flatMap(e => [e.name, e.tip]),
        ];
        expect(rest.filter(t => heldBack.test(t))).toEqual([]);
    });
});
