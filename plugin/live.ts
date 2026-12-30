import type { PluginModule } from '@mabelguide/sdk/plugin';
import { saPack } from './sonic-adventure/pack.js';
import { saSource } from './sonic-adventure/source.js';

const plugin: PluginModule = { id: 'dreamcast', packs: [saPack], sources: [saSource] };
export default plugin;
