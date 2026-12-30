import fs from 'node:fs';
import { declaresFile, fileLines, gamesFileGrants } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import assets from './assets.js';

/*
 * What the manifest must agree with that `validate` and `support` can't see. They check the rest:
 * the builds the code reads (both ways), and `icons` against the pictures a pack shows.
 */
/* the parts read here; the build parses the whole file with PluginManifestSchema */
const manifest = z
    .object({
        name: z.string(),
        version: z.string(),
        games: z.array(z.object({ id: z.string(), inputs: z.array(z.object({ label: z.string(), folders: z.array(z.string()), files: z.array(z.string()) })).default([]) })),
    })
    .parse(JSON.parse(fs.readFileSync(new URL('./manifest.json', import.meta.url), 'utf8')));
const pkg = z
    .object({ version: z.string() })
    .parse(JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')));

/* a word in capitals with no lower case ("N64", "PS1", "GC") is an abbreviation */
const ABBREVIATION = /^(?=.*[A-Z])[A-Z0-9]{2,}$/;

describe('plugin manifest', () => {
    /* `name` heads the plugin's card in Settings: what the player knows it as, the console in full
     * or the game or port, with no bracketed note and no bare abbreviation (the maintainer,
     * 2026-12-14: "N64 (emulator)" and "PlayStation (PS1)" sat beside "GameCube") */
    it('is named as the player knows it', () => {
        expect(manifest.name).not.toMatch(/[()[\]{}]/);
        expect(manifest.name.split(/\s+/).filter(w => ABBREVIATION.test(w))).toEqual([]);
    });

    /* the release checks the tag against both, but only once the tag is pushed */
    it('carries the package version', () => {
        expect(manifest.version).toBe(pkg.version);
    });

    /* the app offers Build only for a game with input folders: five mabelguide-n64 games had
     * extractors and none, so players couldn't build their maps (2026-12-06) */
    it('gives every game the assets module builds an input to build from', () => {
        const without = [...assets.extractors.keys()].filter(
            id => (manifest.games.find(g => g.id === id)?.inputs.length ?? 0) === 0,
        );
        expect(without).toEqual([]);
    });

    describe('where the disc is looked for', () => {
        const inputs = manifest.games.find(g => g.id === 'sonic-adventure')?.inputs ?? [];
        const CONSOLE = '~/.local/share/chimera/content/dreamcast';
        /* whether a folder the build offers hands it this file */
        const handed = (file: string): boolean =>
            inputs.some(l =>
                l.folders.some(f => {
                    if (!file.startsWith(`${f}/`)) return false;
                    const parts = file.slice(f.length + 1).split('/');
                    const name = parts.pop() ?? '';
                    return parts.length < 2 && declaresFile(l.files, parts[0] ?? '', name);
                }),
            );

        it.each([
            ['in a folder of its own', '/Sonic Adventure/disc.gdi', true],
            ['its track beside it', '/Sonic Adventure/track03.bin', true],
            ['in a folder named another plain way', '/sonic_adventure/track03.bin', true],
            ['in a folder named for its release', '/Sonic Adventure (USA)/disc.gdi', true],
            ["straight in the console's folder", '/disc.gdi', true],
            ['two folders down', '/discs/sonic/disc.gdi', false],
            ['another kind of file', '/Sonic Adventure/save.vmu', false],
        ])('SA-35: finds a disc file %s', (_, file, found) => {
            expect(handed(`${CONSOLE}${file}`)).toBe(found);
        });

        it("SA-35: offers the disc's own folder before the one round it, whose stray file would be built from", () => {
            expect(inputs[0]?.folders).toEqual(inputs[1]?.folders.map(f => `${f}/Sonic Adventure`));
        });

        it('SA-35: says each folder and what it reads there, the types only', () => {
            const lines = fileLines(gamesFileGrants([{ inputs }]));
            expect(lines).toHaveLength(inputs.flatMap(l => l.folders).length);
            const said = (folder: string) => lines.find(l => l.folder === folder)?.files;
            expect(said(`${CONSOLE}/Sonic Adventure`)).toBe('every .gdi file, every .bin file, every .raw file');
            expect(said(CONSOLE)).toBe('every .gdi file, every .bin file, every .raw file; in each folder inside it: every .gdi file, every .bin file, every .raw file');
        });
    });
});
