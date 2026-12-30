import { padProblems, padSets, padUses, type GamePack } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import plugin from './live.js';

/*
 * How to Play's rows on the game's pad (the core's docs/specs/pad-ref.md, #537): each row says in
 * words which buttons it takes, and in ids for the drawing (`buttons`, `with`). The words are what
 * the sources were read for, so the ids are checked against them. The same test is in every plugin
 * repo with a pad; only what's above `howTo` is the repo's own.
 */

const PAD = 'dreamcast';

/** The words a row uses for a button, and the pad's ids for it. */
const BUTTON_WORDS: ReadonlyArray<readonly [RegExp, ...string[]]> = [
    [/\bThumb Pad\b|\bthe pad\b/i, 'stick'],
    [/\bD-Pad\b/, 'dpad'],
    [/\bL and R Triggers\b/, 'L', 'R'],
    [/\bStart\b/, 'start'],
    [/\bA\b/, 'A'],
    [/\bB\b/, 'B'],
    [/\bX\b/, 'X'],
    [/\bY\b/, 'Y'],
];

/** The words that say a button is held. */
const HOLDING = /\b(hold|held|holding|let go|lets? go)\b/i;

interface PadNotes {
    /** the pads drawn: `shared`, or one for each entry with moves of its own */
    sets: string[];
    /** the buttons held while another is pressed, by entry and label */
    heldWith?: Record<string, string[]>;
    /** a button a row's words mention that the row isn't for, by entry and label */
    unjoined?: Record<string, string[]>;
    /** entries, or an entry's rows, that are about no button */
    withoutButtons?: string[];
    /** rows whose words say "hold" of something but the button */
    notHeld?: string[];
}
const GAMES: Readonly<Record<string, PadNotes>> = {
    /* each character's moves are a set of their own, with the controller's shared rows */
    'sonic-adventure': {
        sets: ['how_sonic', 'how_tails', 'how_knuckles', 'how_amy', 'how_gamma', 'how_big'],
        heldWith: {
            'how_controls/A, B, X, Y and Start together': ['A', 'B', 'X', 'Y'],
            'how_knuckles/Dig': ['A'],
        },
        /* the pad steers what the button does */
        unjoined: {
            'how_controls/B, X or Y Button, held while carrying': ['stick'],
            'how_sonic/Spin dash': ['stick'],
            'how_knuckles/Glide': ['stick'],
            'how_amy/Spinning hammer': ['stick'],
            'how_big/Cast': ['stick'],
        },
        /* the spin attack is the jump itself, which has A already; each mini-game has buttons of its own, which would
         * draw as every character's */
        withoutButtons: ['how_sonic/Spin attack', 'how_boxes', 'how_mini-games'],
        /* done by letting go */
        notHeld: ['how_tails/Drop'],
    },
};

const howTo = (pack: GamePack) => {
    const section = (pack.catalogue.reference ?? []).find(s => s.id === 'how_to_play');
    if (!section) throw new Error(`${pack.id} has no How to Play`);
    return section;
};
/** Every row that names a button, by its entry and label. */
const buttonRows = (pack: GamePack) =>
    howTo(pack).entries.flatMap(e =>
        (e.rows ?? []).filter(r => r.buttons).map(r => ({ at: `${e.id}/${r.label}`, words: `${r.label}. ${r.detail}`, row: r })),
    );
const idsInWords = (text: string) => BUTTON_WORDS.flatMap(([word, ...ids]) => (word.test(text) ? ids : []));
/** Each pad drawn, with every use shown. */
const everyPad = (pack: GamePack) =>
    padSets(howTo(pack)).map(set => ({ set, ...padUses(set.pad, set.entries, () => 'shown') }));

describe('how to play on the pad', () => {
    it('PAD-01: covers every game', () => expect(plugin.packs.map(p => p.id)).toEqual(Object.keys(GAMES)));

    describe.each(plugin.packs.map(p => [p.id, p] as const))('%s', (id, pack) => {
        const game = GAMES[id];
        if (!game) throw new Error(`no pad notes for ${id}`);

        it('PAD-01: draws the game’s own pad, naming only buttons it has', () => {
            expect(padProblems([howTo(pack)])).toEqual([]);
            expect(everyPad(pack).map(({ set }) => [set.id, set.pad])).toEqual(game.sets.map(s => [s, PAD]));
            expect(howTo(pack).pad).toBe(PAD);
        });

        it('PAD-01: gives each row the buttons its own words name, and no others', () => {
            const unjoined = Object.fromEntries(
                buttonRows(pack).flatMap(({ at, words, row }) => {
                    const joined = [...(row.buttons ?? []), ...(row.with ?? [])];
                    const named = idsInWords(words);
                    expect(joined.filter(b => !named.includes(b)), `${at}: joined, not named`).toEqual([]);
                    const rest = named.filter(b => !joined.includes(b));
                    return rest.length > 0 ? [[at, rest]] : [];
                }),
            );
            expect(unjoined).toEqual(game.unjoined ?? {});
        });

        it('PAD-01: leaves only the rows about no button without one', () => {
            const without = howTo(pack).entries.flatMap(e => {
                const rows = (e.rows ?? []).filter(r => !r.buttons);
                return rows.length === e.rows?.length ? [e.id] : rows.map(r => `${e.id}/${r.label}`);
            });
            expect(without).toEqual(game.withoutButtons ?? []);
        });

        it('PAD-01: says which buttons are held, and which are pressed together', () => {
            const rows = buttonRows(pack);
            const heldWith = rows.flatMap(({ at, row }) => (row.with ? [[at, row.with]] : []));
            expect(Object.fromEntries(heldWith)).toEqual(game.heldWith ?? {});
            for (const { at, words, row } of rows) {
                if (/\btogether\b/i.test(words)) expect(row.with, at).toBeDefined();
                if (row.with) expect(words, at).toMatch(/\b(together|hold|held)\b/i);
                if (row.when?.includes('held')) expect(words, at).toMatch(HOLDING);
            }
            const loose = rows.filter(({ words, row }) => HOLDING.test(words) && !row.with && !row.when?.includes('held'));
            expect(loose.map(r => r.at)).toEqual(game.notHeld ?? []);
        });

        it('PAD-02: gives no button two uses in the same words', () => {
            for (const { set, byButton } of everyPad(pack)) {
                expect(byButton.size, set.id).toBeGreaterThan(0);
                for (const [button, uses] of byButton) {
                    const words = uses.map(u => u.text.toLowerCase());
                    expect(new Set(words).size, `${set.id}, ${button}: ${words.join(' / ')}`).toBe(words.length);
                }
            }
        });

        it('PAD-02: keeps the words on a line short', () => {
            for (const { uses } of everyPad(pack)) for (const u of uses) expect(u.text, u.label).toMatch(/^[^;]{1,32}$/);
        });

        /* the app draws a row by its label */
        it('PAD-02: gives no two rows of an entry the same label', () => {
            for (const e of howTo(pack).entries) {
                const labels = (e.rows ?? []).map(r => r.label);
                expect(new Set(labels).size, e.id).toBe(labels.length);
            }
        });
    });
});
