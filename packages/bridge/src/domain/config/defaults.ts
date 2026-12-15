import { CONFIG_DEFAULTS } from '@screenreader-speech-capture/shared/rules';
import type { Config, ConfigSettings } from './types.js';

const defaults: ConfigSettings = CONFIG_DEFAULTS;

/**
 * The configuration without a config file, flags or variables. Checked by assertion: a test holds
 * it to `CONFIG_RULES` (`validate.test.ts`), and every other `Config` is made from it.
 */
export const DEFAULT_CONFIG = defaults as Config;
