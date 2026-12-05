import { API_LIMITS, isTrimmedLabel } from '@screenreader-speech-capture/shared/rules';
import { ClientConfigError } from './errors.js';

/** The `run` label of the Playwright fixture's sessions (docs/usage/client.md#run-label). */
export const RUN_ENV = 'SR_SPEECH_RUN';

/**
 * The run label taken from the value of {@link RUN_ENV}. If it is empty or unset, there is one
 * label per Playwright run: workers are children of the runner, so they share its pid. Throws
 * {@link ClientConfigError} for a value the bridge would refuse, so the error names the variable.
 */
export function runLabel(raw: string | undefined, runnerPid: number): string {
  const label = raw?.trim();
  if (label === undefined || label === '') return `playwright pid ${runnerPid}`;
  if (!isTrimmedLabel(label, API_LIMITS.sessionLabelLength)) {
    throw new ClientConfigError(
      `${RUN_ENV} must be at most ${API_LIMITS.sessionLabelLength} characters, got ${label.length}`,
    );
  }
  return label;
}
