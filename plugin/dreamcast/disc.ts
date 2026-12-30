import { Bytes, isCoreInput, type InputFile } from '@mabelguide/sdk';

/*
 * A Dreamcast GD-ROM as a `.gdi` and its track files: the `.gdi` is a text table of the tracks
 * (number, first sector, type, sector size, file, offset). The game's files are an ISO 9660 file
 * system in the high-density area, which starts at sector 45000 with IP.BIN; its sector numbers
 * count from the disc's start, so a file's sector is found in the track that holds it. Raw
 * sectors are 2352 bytes, their 2048 bytes of data after a 16-byte header (Mode 1). The same
 * layout as the core's packages/sources/src/platforms/dreamcast/dreamcast-disc.ts reads for the
 * build id.
 */

export const HIGH_DENSITY_LBA = 45000;
const DATA_BYTES = 2048;
const RAW_BYTES = 2352;
const RAW_DATA_OFFSET = 16;
const DATA_TRACK = 4;
/* ISO 9660: the primary volume descriptor's sector, past 16 system sectors */
const PVD_SECTOR = 16;
const PVD_ROOT_RECORD = 156;
const DIR_FLAG = 0x02;
/** A `.gdi` is a few lines: more is another file named `.gdi`. */
const GDI_MAX_BYTES = 4096;
/** The most entries a disc's directories hold in all: a loop, not a disc. */
const MAX_FILES = 100_000;
/* IP.BIN: the hardware id, the product number and version */
const HARDWARE_ID = 'SEGA SEGAKATANA';
const PRODUCT_OFFSET = 0x40;
const PRODUCT_BYTES = 10;
const VERSION_OFFSET = 0x4a;
const VERSION_BYTES = 6;

export interface GdiTrack {
    readonly number: number;
    readonly lba: number;
    readonly data: boolean;
    readonly sectorBytes: number;
    readonly file: string;
}

/* `3 45000 4 2352 track03.bin 0`, or the file name in quotes when it has spaces */
const TRACK_LINE = /^(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(?:"([^"]+)"|(\S+))\s+(\d+)$/;

/** A `.gdi`'s tracks; null for text that isn't one (its first line isn't a track count). Throws
 * on one that starts as a `.gdi` and can't be read. */
export function parseGdi(text: string): GdiTrack[] | null {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l !== '');
    const count = /^\d{1,3}$/.test(lines[0] ?? '') ? Number(lines[0]) : null;
    if (count === null) return null;
    const tracks = lines.slice(1).map(line => {
        const m = TRACK_LINE.exec(line);
        if (!m) throw new Error(`a .gdi line that isn't a track (${JSON.stringify(line)})`);
        const sectorBytes = Number(m[4]);
        if (sectorBytes !== RAW_BYTES && sectorBytes !== DATA_BYTES) throw new Error(`a .gdi track with ${sectorBytes}-byte sectors`);
        return { number: Number(m[1]), lba: Number(m[2]), data: Number(m[3]) === DATA_TRACK, sectorBytes, file: m[5] ?? m[6] ?? '' };
    });
    if (tracks.length !== count) throw new Error(`a .gdi that says ${count} tracks and lists ${tracks.length}`);
    return tracks;
}

export interface DiscFile {
    readonly path: string;
    readonly lba: number;
    readonly size: number;
}

export interface Disc {
    readonly product: string;
    readonly version: string;
    /** every file, by its path in upper case without its `;1` (`SONICADV/STG01.PRS`) */
    readonly files: ReadonlyMap<string, DiscFile>;
    read(path: string): Uint8Array;
}

const baseName = (name: string): string => name.slice(name.lastIndexOf('/') + 1);
const folderOf = (name: string): string => name.slice(0, name.lastIndexOf('/') + 1);

interface OpenTrack {
    readonly track: GdiTrack;
    readonly input: InputFile;
}

function sectorReader(tracks: readonly OpenTrack[]) {
    const area = [...tracks].filter(t => t.track.data && t.track.lba >= HIGH_DENSITY_LBA).sort((a, b) => b.track.lba - a.track.lba);
    return (lba: number, count: number): Uint8Array => {
        const t = area.find(a => a.track.lba <= lba);
        if (!t) throw new Error(`no data track holds sector ${lba}`);
        const { sectorBytes } = t.track;
        const first = lba - t.track.lba;
        if ((first + count) * sectorBytes > t.input.size) throw new Error(`sector ${lba + count - 1} is past the end of ${t.track.file}`);
        const raw = t.input.read(first * sectorBytes, count * sectorBytes);
        if (sectorBytes === DATA_BYTES) return raw;
        const out = new Uint8Array(count * DATA_BYTES);
        for (let i = 0; i < count; i++) {
            const at = i * RAW_BYTES + RAW_DATA_OFFSET;
            out.set(raw.subarray(at, at + DATA_BYTES), i * DATA_BYTES);
        }
        return out;
    };
}

const latin1 = (b: Uint8Array, at: number, n: number): string => new Bytes(b).toString('latin1', at, at + n);
const u32 = (b: Uint8Array, at: number): number => ((b[at] ?? 0) | ((b[at + 1] ?? 0) << 8) | ((b[at + 2] ?? 0) << 16) | ((b[at + 3] ?? 0) << 24)) >>> 0;

function listFiles(read: (lba: number, count: number) => Uint8Array): Map<string, DiscFile> {
    const pvd = read(HIGH_DENSITY_LBA + PVD_SECTOR, 1);
    if (latin1(pvd, 1, 5) !== 'CD001') throw new Error('the high-density area has no ISO 9660 volume');
    const files = new Map<string, DiscFile>();
    const walk = (lba: number, size: number, prefix: string) => {
        const data = read(lba, Math.ceil(size / DATA_BYTES));
        for (let at = 0; at < size; ) {
            const length = data[at] ?? 0;
            if (length === 0) {
                at = (Math.floor(at / DATA_BYTES) + 1) * DATA_BYTES;
                continue;
            }
            const nameLength = data[at + 32] ?? 0;
            const name = latin1(data, at + 33, nameLength);
            if (name !== '\0' && name !== '\x01') {
                const entry = { lba: u32(data, at + 2), size: u32(data, at + 10) };
                const path = prefix + name.split(';')[0]?.toUpperCase();
                if (files.size >= MAX_FILES) throw new Error(`more than ${MAX_FILES} files: a directory that loops`);
                if ((data[at + 25] ?? 0) & DIR_FLAG) walk(entry.lba, entry.size, `${path}/`);
                else files.set(path, { path, ...entry });
            }
            at += length;
        }
    };
    walk(u32(pvd, PVD_ROOT_RECORD + 2), u32(pvd, PVD_ROOT_RECORD + 10), '');
    return files;
}

/** The track files a `.gdi` names, or undefined when it isn't one or they aren't all there. Throws
 * on one that can't be read. */
function tracksOf(gdi: InputFile, inputs: readonly InputFile[]): OpenTrack[] | undefined {
    const head = Math.min(gdi.size, GDI_MAX_BYTES);
    const parsed = parseGdi(latin1(gdi.read(0, head), 0, head));
    if (!parsed) return undefined;
    const folder = folderOf(gdi.name).toLowerCase();
    const open = parsed.flatMap((track): OpenTrack[] => {
        const input = inputs.find(f => folderOf(f.name).toLowerCase() === folder && baseName(f.name).toLowerCase() === track.file.toLowerCase());
        return input ? [{ track, input }] : [];
    });
    return open.length === parsed.length ? open : undefined;
}

/** IP.BIN's product number and version (`MK-51000`, `V1.005`), or null when the first sector of
 * the high-density area isn't a Dreamcast's IP.BIN. */
export function readIpBin(sector: Uint8Array): { product: string; version: string } | null {
    if (latin1(sector, 0, HARDWARE_ID.length) !== HARDWARE_ID) return null;
    return {
        product: latin1(sector, PRODUCT_OFFSET, PRODUCT_BYTES).replace(/[ \0]+$/, ''),
        version: latin1(sector, VERSION_OFFSET, VERSION_BYTES),
    };
}

/** A disc from its tracks: IP.BIN read, the file system listed. */
export function openDisc(tracks: readonly OpenTrack[]): Disc {
    const read = sectorReader(tracks);
    const ip = readIpBin(read(HIGH_DENSITY_LBA, 1));
    if (!ip) throw new Error(`sector ${HIGH_DENSITY_LBA} holds no Dreamcast IP.BIN`);
    const files = listFiles(read);
    return {
        ...ip,
        files,
        read: path => {
            const f = files.get(path);
            if (!f) throw new Error(`the disc has no ${path}`);
            return read(f.lba, Math.ceil(f.size / DATA_BYTES)).slice(0, f.size);
        },
    };
}

export type DiscSearch =
    | { readonly kind: 'found'; readonly disc: Disc }
    /** `unread`: each `.gdi` that couldn't be read, by its name, and why */
    | { readonly kind: 'missing'; readonly unread: readonly string[] };

/** The disc among the inputs whose IP.BIN names this product and version. */
export function findDisc(inputs: readonly InputFile[], product: string, version: string): DiscSearch {
    const unread: string[] = [];
    for (const gdi of inputs) {
        if (isCoreInput(gdi.name) || !/\.gdi$/i.test(gdi.name)) continue;
        try {
            const tracks = tracksOf(gdi, inputs);
            const ip = tracks && readIpBin(sectorReader(tracks)(HIGH_DENSITY_LBA, 1));
            if (tracks && ip?.product === product && ip.version === version) return { kind: 'found', disc: openDisc(tracks) };
        } catch (e) {
            /* a folder of discs holds other games', and one that can't be read mustn't stop this
             * one's build: it is passed over, and its reason told when this one isn't found */
            unread.push(`${gdi.name}: ${e instanceof Error ? e.message : String(e)}`);
        }
    }
    return { kind: 'missing', unread };
}
