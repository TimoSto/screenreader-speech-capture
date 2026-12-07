import type { Config, ConfigSettings } from './types.js';

const defaults: ConfigSettings = {
  tcp: {
    host: '127.0.0.1',
    port: 4449,
    encoding: 'windows-1252',
    maxLineBytes: 16384,
  },
  http: { host: '0.0.0.0', port: 5151, allowedHosts: [] },
  playwright: { enabled: true, port: 3000, version: null },
  mcp: { enabled: true, port: 8931 },
  buffer: { maxEntries: 10000 },
  log: { level: 'info', file: null, consoleSpeech: false },
};

/**
 * The configuration without a config file, flags or variables. Checked by assertion: a test holds
 * it to `CONFIG_RULES` (`validate.test.ts`), and every other `Config` is made from it.
 */
export const DEFAULT_CONFIG = defaults as Config;
