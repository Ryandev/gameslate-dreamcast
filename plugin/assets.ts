import type { PluginAssetsModule } from '@mabelguide/sdk/plugin';
import { saExtractor } from './sonic-adventure/tools/assets.js';

/* What the cog's extraction jobs build from the player's own discs: Sonic Adventure's maps. */
const plugin: PluginAssetsModule = {
    id: 'dreamcast',
    extractors: new Map([['sonic-adventure', saExtractor]]),
};
export default plugin;
