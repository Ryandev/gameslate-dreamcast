import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkCatalogue } from '@gameslate/sdk';
import { buildPlugin } from '@gameslate/sdk/build';
import { inspectPlugin, loadQuickJs, readPluginManifest } from '@gameslate/sdk/host';
import { expect, it } from 'vitest';
import { fakeSaMemory, fakeSaRam } from './sonic-adventure/fixtures/fake-ram.js';

/*
 * Building the bundle and loading it in QuickJS took 4.1-4.4 s for gameslate-n64 at a load average
 * of 30-50, and ran past vitest's 5 s default twice at about 27 (2026-12-06): this test gets room
 * for its own work, not a raised global default.
 */
const BUILD_AND_SANDBOX_TIMEOUT_MS = 30_000;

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
            counters: { act: 2, rings: 12, time: 5000 },
        });
        /* lives and score have no evidence yet: unknown, not 0 */
        expect(state?.counters).not.toHaveProperty('lives');
        expect(state?.counters).not.toHaveProperty('score');
        expect(plugin.live.packs.map(p => p.id)).toEqual(['sonic-adventure']);
        /* the pack contract: every condition, slot and counter names something the catalogue has */
        for (const pack of plugin.live.packs) expect(checkCatalogue(pack.catalogue)).toEqual([]);
    },
    BUILD_AND_SANDBOX_TIMEOUT_MS,
);
