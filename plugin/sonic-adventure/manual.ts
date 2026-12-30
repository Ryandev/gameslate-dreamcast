import { guard, type Condition, type ReferenceSection } from '@mabelguide/sdk';
import { SA_BOSSES_SECTION } from './bosses.js';
import { SA_BACKSTORY, SA_HOW_TO_PLAY, SA_PEOPLE, SA_STORY, type SaStoryPart } from './manual-text.js';
import { eventFlag } from './pins.js';
import { playableFlag, storyClearFlagOf, storyStages } from './progress.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): the backstory, the story so far,
 * the people, how to play, the bosses beaten (bosses.ts). The rest of the text is manual-text.ts; this file says when each part of the story
 * is safe to show, from the event flags the pack already reads (progress.ts): who is playable,
 * and the stages each story records cleared.
 *
 * A part opens on its character being playable and every stage of that story up to its own, in
 * the order the story plays them (storyStages), not on its own stage alone: Sky Chase's and Sand
 * Hill's flags (and the bosses', which gate nothing) haven't been seen on a screen, only the
 * action stages' (README, Verification), so a misread flag can only hold a part back. Each story
 * gates on its own flags alone: the stories can be played in any order once open. Outside a
 * stage (the menus) the flags aren't read and every gated part reads unknown.
 */

export const SA_STORY_SECTION_ID = 'story_so_far';
export const storyEntryId = (part: SaStoryPart): string => `story_${part.id}`;

/** What opens a part: its character playable, and their story's stages cleared up to `after`. */
export function storyGate(part: SaStoryPart): Condition {
    const playable = eventFlag(playableFlag(part.character));
    if (part.after === null) return playable;
    const stages = storyStages(part.character);
    const at = stages.indexOf(part.after);
    guard(at >= 0, `sonic-adventure: ${part.character}'s story plays no stage ${part.after}`);
    return { all: [playable, ...stages.slice(0, at + 1).map(stage => eventFlag(storyClearFlagOf(part.character, stage)))] };
}

const notesOf = (notes: readonly string[]) => (notes.length > 0 ? { notes: [...notes] } : {});

/** The manual's sections, in the order a manual reads. */
export function manualSections(): ReferenceSection[] {
    return [
        {
            id: 'backstory',
            title: 'Backstory',
            entries: SA_BACKSTORY.map(b => ({ id: `backstory_${b.id}`, title: b.title, summary: b.summary, ...notesOf(b.notes) })),
        },
        {
            id: SA_STORY_SECTION_ID,
            title: 'The Story So Far',
            intro: 'Each story’s parts open as that story’s stages are cleared. The stories can be played in any order.',
            entries: SA_STORY.map(p => ({ id: storyEntryId(p), title: p.title, summary: p.summary, ...notesOf(p.notes), revealWhen: storyGate(p) })),
        },
        {
            id: 'people',
            title: 'People',
            intro: 'The six heroes, and who they run into.',
            entries: SA_PEOPLE.map(p => ({ id: `person_${p.id}`, title: p.title, summary: p.summary, where: p.where, ...notesOf(p.notes ?? []) })),
        },
        {
            id: 'how_to_play',
            title: 'How to Play',
            pad: 'dreamcast',
            intro: 'The controller, each character’s moves and goal, rings, the fields and stages, emblems, the Chao and saving.',
            entries: SA_HOW_TO_PLAY.map(h => ({
                id: `how_${h.id}`,
                title: h.title,
                ...(h.pad ? { pad: h.pad } : {}),
                summary: h.summary,
                ...(h.rows ? { rows: h.rows.map(r => ({ ...r })) } : {}),
                ...notesOf(h.notes ?? []),
            })),
        },
        SA_BOSSES_SECTION,
    ];
}

export const SA_MANUAL: ReferenceSection[] = manualSections();
