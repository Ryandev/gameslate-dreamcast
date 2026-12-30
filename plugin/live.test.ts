import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkCatalogue, progressCountProblems, spoilerProblems } from '@mabelguide/sdk';
import { buildPlugin } from '@mabelguide/sdk/build';
import { inspectPlugin, loadQuickJs, readPluginManifest } from '@mabelguide/sdk/host';
import { expect, it } from 'vitest';
import { fakeSaMemory, fakeSaRam } from './sonic-adventure/fixtures/fake-ram.js';

/*
 * Building the bundle and loading it in QuickJS took 4.1-4.4 s for mabelguide-n64 at a load average
 * of 30-50, and ran past vitest's 5 s default twice at about 27 (2026-12-06): this test gets room
 * for its own work, not a raised global default.
 */
const BUILD_AND_SANDBOX_TIMEOUT_MS = 30_000;
/*
 * A clock that never moves: this test isn't about the sandbox's time budgets, and on the real
 * clock a load or poll slow on a loaded machine was cut off as over its budget (2026-12-18).
 * The core holds each budget with its own test. The plugin's code here must end by itself.
 */
const stillClock = (): number => 0;

/* The plugin as the core runs it: built, checked and loaded in the core's own sandbox. */
it(
    'SA-02: reads Sonic Adventure in the sandbox',
    async () => {
        const out = fs.mkdtempSync(path.join(os.tmpdir(), 'dreamcast-'));
        await buildPlugin({
            srcDir: path.resolve(__dirname),
            outDir: out,
            testedWith: ['test'],
        });
        const read = readPluginManifest(out);
        if ('problem' in read) throw new Error(read.problem);
        const plugin = inspectPlugin(await loadQuickJs(), out, read.manifest, {
            coreVersion: 'test',
            log: () => {},
            now: stillClock,
        });
        if (typeof plugin === 'string') throw new Error(plugin);
        const memory = fakeSaMemory(
            fakeSaRam({ gameMode: 4, stage: 4, act: 1, character: 3, rings: 12, seconds: 5 }),
        );
        const state = plugin.live.sources[0]?.createSession(memory)?.poll();
        expect(state).toMatchObject({
            phase: 'in_stage',
            locationId: 'speed-highway',
            variant: 'knuckles',
        });
        /* every story at its start, as the fake RAM's zeros say (story.ts) */
        const untold = Object.fromEntries(['sonic', 'tails', 'knuckles', 'amy', 'e-102', 'big', 'last'].map(s => [`told-${s}`, 1]));
        /* the shipped groups: lives tracked; no score off a board mini game (the HUD draws none) */
        expect(state?.counters).toEqual({ act: 2, rings: 12, 'lives-knuckles': 4, time: 5000, emblems: 0, ...untold });
        const board = plugin.live.sources[0]
            ?.createSession(
                fakeSaMemory(fakeSaRam({ gameMode: 9, stage: 38, menuTrial: 1, score: 30 })),
            )
            ?.poll();
        expect(board?.counters).toEqual({ act: 1, rings: 0, 'lives-sonic': 4, score: 30, emblems: 0, ...untold });
        expect(plugin.live.packs.map(p => p.id)).toEqual(['sonic-adventure']);
        /* the pack contract: every condition, slot and counter names something the catalogue has */
        for (const pack of plugin.live.packs) expect(checkCatalogue(pack.catalogue)).toEqual([]);
        /* always-drawn text (a chip, a title) names nothing the pack gates with revealWhen: the
         * core's spoiler level would hold the gated thing back and the text would give it away */
        for (const pack of plugin.live.packs) expect(spoilerProblems(pack.catalogue)).toEqual([]);
        /* design rule 12: a count toward a whole opens the checklist of what's left */
        for (const pack of plugin.live.packs)
            expect(progressCountProblems(pack.catalogue)).toEqual([]);
    },
    BUILD_AND_SANDBOX_TIMEOUT_MS,
);
