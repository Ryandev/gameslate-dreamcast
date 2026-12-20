import { memoryOf, type Memory } from '../../dreamcast/memory.js';
import { SA_STAGE_ACTS } from '../rooms.js';
import { SA_STAGE_COUNT } from '../tools/lands.js';
import { SA_OBJECT_LISTS } from '../tools/sets.js';

/* Hand-made set files and object lists, as tools/sets.ts reads them. No game data. */

export interface FakeEntry {
    kind: number;
    pos: [number, number, number];
    scl?: [number, number, number];
    /** SET_PLAYER, the id's top bit */
    player?: boolean;
}

/** A set file: the count, 28 bytes, then 32 bytes an entry. */
export function fakeSetFile(entries: readonly FakeEntry[]): Uint8Array {
    const data = new Uint8Array(32 + entries.length * 32);
    const view = new DataView(data.buffer);
    view.setUint32(0, entries.length, true);
    entries.forEach((e, i) => {
        const at = 32 + i * 32;
        view.setUint16(at, e.kind | (e.player ? 0x8000 : 0), true);
        /* the angles, which the pins don't read: nonzero, so a misplaced read shows */
        view.setInt16(at + 2, 0x1111, true);
        view.setInt16(at + 4, 0x2222, true);
        view.setInt16(at + 6, 0x3333, true);
        [...e.pos, ...(e.scl ?? [0, 0, 0])].forEach((v, k) => view.setFloat32(at + 8 + k * 4, v, true));
    });
    return data;
}

const MODULE = 0x8c900000;
const KIND_BYTES = 20;

/** RAM with object_lists naming, for each "stage-act", a list whose kinds have these steps. */
export function fakeObjectLists(lists: ReadonlyMap<string, readonly number[]>): Memory {
    const table = new Uint8Array(SA_STAGE_COUNT * SA_STAGE_ACTS * 4);
    const tableView = new DataView(table.buffer);
    const module = new Uint8Array(0x10000);
    const view = new DataView(module.buffer);
    let next = 0;
    for (const [key, steps] of lists) {
        const [stage = 0, act = 0] = key.split('-').map(Number);
        const kinds = next;
        steps.forEach((step, k) => {
            /* create, level, attr, range and param before the step: nonzero, so a misplaced
             * read shows */
            view.setUint32(kinds + k * KIND_BYTES, 0x01020304, true);
            view.setUint32(kinds + k * KIND_BYTES + 12, step, true);
            view.setUint32(kinds + k * KIND_BYTES + 16, 0x8c123456, true);
        });
        const list = kinds + steps.length * KIND_BYTES;
        view.setInt16(list, steps.length, true);
        view.setUint32(list + 4, MODULE + kinds, true);
        next = list + 8;
        tableView.setUint32((stage * SA_STAGE_ACTS + act) * 4, MODULE + list, true);
    }
    return memoryOf([
        { name: 'boot', origin: SA_OBJECT_LISTS, data: table },
        { name: 'module', origin: MODULE, data: module },
    ]);
}
