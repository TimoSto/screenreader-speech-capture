/**
 * What to warn about when Playwright runs `workers` at once: they share one screen reader and one
 * foreground window. `undefined` for one worker.
 */
export function workersWarning(workers: number): string | undefined {
  if (workers <= 1) return undefined;
  return (
    `screenreader-speech-capture: Playwright runs with workers: ${workers}. Screen reader tests ` +
    "share one screen reader and one foreground window, so they replace each other's sessions: " +
    'use workers: 1. A project that is limited to one worker can ignore this.'
  );
}
