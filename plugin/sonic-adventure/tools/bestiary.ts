import { actorLabelToSlug, type ActorNotesFile } from '@mabelguide/sdk';
import type { Memory } from '../../dreamcast/memory.js';
import { enemyFilters, enemyPictureId, SA_ENEMIES, findEnemy, type SaEnemy } from '../enemies.js';
import { getPlaceName, stagePlaceId } from '../places.js';
import type { SetFiles } from './pins.js';
import { lastStoryFileOf, objectSteps, readSet, setFilesOf } from './sets.js';

/*
 * Ref's Enemies, from the player's disc: each act's set files (every character's and the last
 * story's), the kinds they place, and the enemy each kind's step is (enemies.ts). Built on the
 * player's PC, never committed: which places an enemy is met in is read from their disc.
 */

/** The core's limit on a line of an actor note's Where (ActorFactsSchema's `where`, sdk 0.22.0;
 * every place the game has fits its 8 lines: bestiary.test.ts). */
const WHERE_LINE_CHARS = 400;

/** The stages each enemy is placed in, in stage order. */
export function enemyStages(memOf: (stage: number) => Memory, files: SetFiles, acts: ReadonlyMap<number, number>): Map<SaEnemy, number[]> {
    const met = new Map<SaEnemy, Set<number>>();
    for (const [stage, count] of [...acts].sort(([a], [b]) => a - b)) {
        for (let act = 0; act < count; act++) {
            const has = (p: string) => files.has(p);
            const paths = [...new Set([...setFilesOf(stage, act, has), lastStoryFileOf(stage, act, has)])];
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

/** Place names as lines of at most WHERE_LINE_CHARS, none split. */
export function placeLines(names: readonly string[]): string[] {
    const lines: string[] = [];
    for (const name of names) {
        const last = lines.length - 1;
        const joined = last >= 0 ? `${lines[last]}, ${name}` : undefined;
        if (joined !== undefined && joined.length <= WHERE_LINE_CHARS) lines[last] = joined;
        else lines.push(name);
    }
    return lines;
}

/** The actorNotes file: the enemies met, in SA_ENEMIES' order, each with its places (the card's
 * Where, drawn first) and its tip (drawn last). */
export function enemyNotes(met: ReadonlyMap<SaEnemy, readonly number[]>): ActorNotesFile {
    const actors: ActorNotesFile['actors'] = {};
    for (const enemy of SA_ENEMIES) {
        const stages = met.get(enemy);
        if (!stages || stages.length === 0) continue;
        const places = [...new Set(stages.map(s => getPlaceName(stagePlaceId(s))))];
        actors[actorLabelToSlug(enemy.name)] = { name: enemy.name, where: placeLines(places), tip: enemy.tip, picture: enemyPictureId(enemy.name), ...enemyFilters(stages) };
    }
    return { actors };
}
