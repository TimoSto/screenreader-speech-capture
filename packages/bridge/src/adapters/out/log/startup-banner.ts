import type { Config } from '../../../domain/config/index.js';

interface BannerInput {
  config: Config;
  version: string;
  configFile: string;
  /** `null`: the log goes to the console only. */
  logFile: string | null;
}

/**
 * The first lines of the bridge log (docs/usage/operations.md#line-format): one fact per line, so
 * each is easy to find.
 */
export function startupBanner({ config, version, configFile, logFile }: BannerInput): string {
  const { level, consoleSpeech } = config.log;
  const lines = [
    `version ${version}`,
    `config  ${configFile}`,
    `log     level ${level}, ${logFile === null ? 'console only' : `file ${logFile}`}`,
  ];
  if (level !== 'debug') lines.push('speech text is logged at debug');
  else if (consoleSpeech) lines.push('speech text also on the console');
  else if (logFile === null) lines.push('speech text is not shown: no log file');
  else lines.push('speech text goes to the log file only, not to the console');
  return lines.join('\n');
}
