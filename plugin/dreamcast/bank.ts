import { Bytes } from '@mabelguide/sdk';
import { memoryOf, type Memory } from './memory.js';
import type { PvmTexture } from './pvr.js';

/*
 * NJB and PVB, the banks a Dreamcast game's tools packed Ninja models and motions, and their
 * textures, into. Facts from reshaped/sonic-adventure's src/system/binary.c; no code taken.
 *
 * An NJB is a head (its letters, a version, a count), then runs: a 2-byte kind, a 2-byte count and
 * the size after them, up to one of kind 0. A run holds models, or motions, whose pointers are
 * offsets from the run's own first byte; the game turns them into addresses as it loads the bank.
 * Here each run is a memory of its own that starts at 0, so its offsets are its addresses. A
 * motion names its records' list, whose head of two words comes before them.
 *
 * A PVB is a head (its letters, a version, a count), then 16 bytes a texture: where its pixels
 * are, its format, its global index, its width and height.
 */

const NJB_VERSION = 4;
const HEAD_BYTES = 8;
const RUN_HEAD_BYTES = 8;
const RUNS_END = 0;
/** What a motion's records start after, in a bank. */
export const NJB_LIST_HEAD_BYTES = 8;
const PVB_ENTRY_BYTES = 16;

const viewOf = (d: Uint8Array): DataView => new DataView(d.buffer, d.byteOffset, d.byteLength);

function checkHead(d: Uint8Array, letters: string): void {
    if (d.length < HEAD_BYTES || new Bytes(d).toString('latin1', 0, letters.length) !== letters) throw new Error(`not a bank (no ${letters})`);
}

/** The run of an NJB that holds an offset from the bank's start: its memory, and the offset in it. */
export function bankRun(bank: Uint8Array, offset: number): { mem: Memory; at: number } {
    checkHead(bank, 'NJB');
    const v = viewOf(bank);
    if (v.getUint8(3) !== NJB_VERSION) throw new Error(`an NJB of version ${v.getUint8(3)}, not ${NJB_VERSION}`);
    for (let at = HEAD_BYTES; v.getUint16(at, true) !== RUNS_END; ) {
        const start = at + RUN_HEAD_BYTES;
        const end = start + v.getUint32(at + 4, true);
        if (end > bank.length) throw new Error(`an NJB's run at ${at} runs past its end`);
        if (offset >= start && offset < end) return { mem: memoryOf([{ name: `NJB run at ${at}`, origin: 0, data: bank.subarray(start, end) }]), at: offset - start };
        /* runs start on 4 bytes */
        at = (end + 3) & ~3;
    }
    throw new Error(`no run of the NJB holds offset ${offset}`);
}

/** A PVB's textures, in order, as a PVM's are read. */
export function readPvb(bank: Uint8Array): PvmTexture[] {
    checkHead(bank, 'PVB');
    const v = viewOf(bank);
    return Array.from({ length: v.getUint16(4, true) }, (_, i) => {
        const entry = HEAD_BYTES + i * PVB_ENTRY_BYTES;
        return {
            name: `PVB texture ${i}`,
            format: v.getUint32(entry + 4, true),
            width: v.getUint16(entry + 12, true),
            height: v.getUint16(entry + 14, true),
            data: bank.subarray(v.getUint32(entry, true)),
        };
    });
}
