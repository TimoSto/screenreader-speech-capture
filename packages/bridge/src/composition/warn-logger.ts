import type { Logger } from '../application/ports/out/logger.js';

/** A logger that passes errors and warnings on to `warn` and drops the rest. */
export function warnOnlyLogger(warn: (message: string) => void): Logger {
  const quiet = () => undefined;
  return { error: warn, warn, info: quiet, debug: quiet };
}
