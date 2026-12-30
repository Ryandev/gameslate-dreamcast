import type { InputFile } from '@mabelguide/sdk';

/* A hand-made GD-ROM: a .gdi, two small low-density tracks, and the high-density track holding
 * IP.BIN and an ISO 9660 file system with the files a test gives. No game data. */

const DATA = 2048;
const RAW = 2352;
const HIGH_DENSITY = 45000;

export const input = (name: string, data: Uint8Array): InputFile => ({
    name,
    size: data.length,
    read: (offset, length) => data.slice(offset, offset + length),
});

const ascii = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));

export interface FakeDisc {
    product?: string;
    version?: string;
    /** paths at the root or one folder down (`SONICADV/STG01.PRS`) */
    files: Record<string, Uint8Array>;
    /** 2352-byte sectors (Mode 1, the data at 16) or 2048-byte ones */
    raw?: boolean;
    /** where the files sit in the picked folder (`''` or `game/`) */
    folder?: string;
    gdiName?: string;
    /** put the files from this one on (in the order given), and the directories, in a second
     * high-density data track after an audio track, as many discs have them */
    splitAt?: number;
}

/* the audio track between two data tracks, in sectors */
const AUDIO_SECTORS = 150;

function record(name: string, lba: number, size: number, dir: boolean): Uint8Array {
    const id = ascii(name);
    const length = 33 + id.length + ((33 + id.length) % 2);
    const r = new Uint8Array(length);
    const v = new DataView(r.buffer);
    r[0] = length;
    v.setUint32(2, lba, true);
    v.setUint32(10, size, true);
    r[25] = dir ? 2 : 0;
    r[32] = id.length;
    r.set(id, 33);
    return r;
}

function directory(entries: Uint8Array[]): Uint8Array {
    const out = new Uint8Array(DATA);
    let at = 0;
    for (const e of [record('\0', 0, DATA, true), record('\x01', 0, DATA, true), ...entries]) {
        out.set(e, at);
        at += e.length;
    }
    return out;
}

/** The disc's inputs, as the core would list its folder. */
export function fakeDisc(disc: FakeDisc): InputFile[] {
    const sectors = new Map<number, Uint8Array>();
    const ip = new Uint8Array(DATA).fill(0x20);
    ip.set(ascii('SEGA SEGAKATANA '), 0);
    ip.set(ascii((disc.product ?? 'MK-51000').padEnd(10)), 0x40);
    ip.set(ascii(disc.version ?? 'V1.005'), 0x4a);
    sectors.set(0, ip);
    let next = 20;
    const place = (data: Uint8Array) => {
        const first = next;
        for (let i = 0; i * DATA < Math.max(data.length, 1); i++) {
            const s = new Uint8Array(DATA);
            s.set(data.subarray(i * DATA, (i + 1) * DATA));
            sectors.set(next++, s);
        }
        return first;
    };
    const folders = new Map<string, Uint8Array[]>();
    const root: Uint8Array[] = [];
    let split: number | undefined;
    Object.entries(disc.files).forEach(([path, data], index) => {
        if (index === disc.splitAt) {
            split = next;
            next += AUDIO_SECTORS;
        }
        const [a, b] = path.split('/');
        const lba = HIGH_DENSITY + place(data);
        if (b === undefined) root.push(record(`${a};1`, lba, data.length, false));
        else folders.set(a ?? '', [...(folders.get(a ?? '') ?? []), record(`${b};1`, lba, data.length, false)]);
    });
    for (const [name, entries] of folders) {
        const lba = HIGH_DENSITY + place(directory(entries));
        root.push(record(name, lba, DATA, true));
    }
    const rootLba = HIGH_DENSITY + place(directory(root));
    const pvd = new Uint8Array(DATA);
    pvd[0] = 1;
    pvd.set(ascii('CD001'), 1);
    pvd.set(record('\0', rootLba, DATA, true), 156);
    sectors.set(16, pvd);

    const raw = disc.raw ?? true;
    const size = raw ? RAW : DATA;
    const trackOf = (first: number, end: number) => {
        const track = new Uint8Array((end - first) * size);
        for (const [n, s] of sectors) if (n >= first && n < end) track.set(s, (n - first) * size + (raw ? 16 : 0));
        return track;
    };
    const folder = disc.folder ?? '';
    const tracks = [`1 0 4 ${size} track01.bin 0`, `2 600 0 2352 "track 02.raw" 0`, `3 ${HIGH_DENSITY} 4 ${size} track03.bin 0`];
    const files = [
        input(`${folder}track01.bin`, new Uint8Array(size)),
        input(`${folder}TRACK 02.RAW`, new Uint8Array(RAW)),
        input(`${folder}track03.bin`, trackOf(0, split ?? next)),
    ];
    if (split !== undefined) {
        const later = split + AUDIO_SECTORS;
        tracks.push(`4 ${HIGH_DENSITY + split} 0 2352 track04.raw 0`, `5 ${HIGH_DENSITY + later} 4 ${size} track05.bin 0`);
        files.push(input(`${folder}track04.raw`, new Uint8Array(AUDIO_SECTORS * RAW)), input(`${folder}track05.bin`, trackOf(later, next)));
    }
    const gdi = `${tracks.length}\n${tracks.join('\n')}\n`;
    return [input(`${folder}${disc.gdiName ?? 'disc.gdi'}`, ascii(gdi)), ...files];
}
