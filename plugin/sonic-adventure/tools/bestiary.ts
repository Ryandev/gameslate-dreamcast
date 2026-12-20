import { actorLabelToSlug, type ActorNotesFile } from '@gameslate/sdk';
import type { Memory } from '../../dreamcast/memory.js';
import { SA_ENEMIES, findEnemy, type SaEnemy } from '../enemies.js';
import { getPlaceName, stagePlaceId } from '../places.js';
import type { SetFiles } from './pins.js';
import { objectSteps, readSet, setFilesOf } from './sets.js';

/*
 * Ref's Enemies, from the player's disc: each act's set files (every character's), the kinds
 * they place, and the enemy each kind's step is (enemies.ts). Built on the player's PC, never
 * committed: which places an enemy is met in is read from their disc.
 */

/** The core's limit on one fact's text. */
const FACT_CHARS = 80;
/* the place lines' labels, unique as the core keys a card's rows by label: "Where" as on every
 * Ref entry, then the rest of a long list */
const PLACES_LABELS = ['Where', 'Also in', 'And in', 'As well as'] as const;

/** The stages each enemy is placed in, in stage order. */
export function enemyStages(memOf: (stage: number) => Memory, files: SetFiles, acts: ReadonlyMap<number, number>): Map<SaEnemy, number[]> {
    const met = new Map<SaEnemy, Set<number>>();
    for (const [stage, count] of [...acts].sort(([a], [b]) => a - b)) {
        for (let act = 0; act < count; act++) {
            const paths = [...new Set(setFilesOf(stage, act, p => files.has(p)))];
            /* an act with no set file places nothing, and its list may be none (pins.ts skips it too) */
            if (paths.every(p => p === undefined)) continue;
            /* memOf unpacks the stage's module (once a run): only for a stage that places something */
            const steps = objectSteps(memOf(stage), stage, act);
            for (const path of paths) {
                if (path === undefined) continue;
                for (const entry of readSet(files.read(path))) {
                    /* a kind past the act's list places nothing (pins.ts says why) */
                    const step = steps[entry.kind];
                    if (step === undefined) continue;
                    const enemy = findEnemy(stage, step);
                    if (enemy) (met.get(enemy) ?? met.set(enemy, new Set()).get(enemy))?.add(stage);
                }
            }
        }
    }
    return new Map([...met].map(([enemy, stages]) => [enemy, [...stages].sort((a, b) => a - b)]));
}

/** Place names as lines of at most FACT_CHARS, each a fact of its own. */
export function placeLines(names: readonly string[]): string[] {
    const lines: string[] = [];
    for (const name of names) {
        const last = lines.length - 1;
        const joined = last >= 0 ? `${lines[last]}, ${name}` : undefined;
        if (joined !== undefined && joined.length <= FACT_CHARS) lines[last] = joined;
        else lines.push(name);
    }
    return lines;
}

function placesLabel(enemy: SaEnemy, line: number): string {
    const label = PLACES_LABELS[line];
    if (label === undefined) throw new Error(`${enemy.name} is met in more places than ${PLACES_LABELS.length} lines hold`);
    return label;
}

/** The actorNotes file: the enemies met, in SA_ENEMIES' order, each with its places and tip. */
export function enemyNotes(met: ReadonlyMap<SaEnemy, readonly number[]>): ActorNotesFile {
    const actors: ActorNotesFile['actors'] = {};
    for (const enemy of SA_ENEMIES) {
        const stages = met.get(enemy);
        if (!stages || stages.length === 0) continue;
        const places = [...new Set(stages.map(s => getPlaceName(stagePlaceId(s))))];
        actors[actorLabelToSlug(enemy.name)] = {
            name: enemy.name,
            stats: [...placeLines(places).map((value, i) => ({ label: placesLabel(enemy, i), value })), { label: 'Tip', value: enemy.tip }],
        };
    }
    return { actors };
}
