import type { Logger } from '../../../application/ports/out/logger.js';

/**
 * A `Logger` that sends the lines `isNoise` accepts to `debug` and everything else on unchanged.
 * `isNoise` may keep state, to drop a banner of several lines.
 */
export function quietOutput(output: Logger, isNoise: (line: string) => boolean): Logger {
  const through = (level: keyof Logger) => (line: string) =>
    isNoise(line) ? output.debug(line) : output[level](line);
  return {
    error: output.error.bind(output),
    warn: through('warn'),
    info: through('info'),
    debug: output.debug.bind(output),
  };
}

/** "Listening on <loopback URL>": the child's own port, which clients don't use. */
export const listeningLine = (line: string): boolean => /^Listening on /.test(line);
