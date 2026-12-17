import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  mergeConfig,
  validatePatch,
  type ConfigPatch,
} from '../../../domain/config/index.js';
import { startupBanner } from './startup-banner.js';

const banner = (log: ConfigPatch['log'], logFile: string | null) =>
  startupBanner({
    config: mergeConfig(DEFAULT_CONFIG, validatePatch({ log })),
    version: '1.2.3',
    configFile: '/cfg.json',
    logFile,
  }).split('\n');

describe('startupBanner', () => {
  it('names the version, the config file, the log level and the log file', () => {
    expect(banner({ level: 'error' }, '/bridge.log')).toEqual([
      'version 1.2.3',
      'config  /cfg.json',
      'log     level error, file /bridge.log',
      'speech text is logged at debug',
    ]);
  });

  it.each([
    [true, null, 'speech text also on the console'],
    [true, '/bridge.log', 'speech text also on the console'],
    [false, null, 'speech text is not shown: no log file'],
    [false, '/bridge.log', 'speech text goes to the log file only, not to the console'],
  ])(
    'at debug, says where the speech text goes (console %s, file %s)',
    (consoleSpeech, logFile, hint) => {
      expect(banner({ level: 'debug', consoleSpeech }, logFile).at(-1)).toBe(hint);
    },
  );
});
