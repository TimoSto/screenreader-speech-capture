// Options the Vitest projects share. Each project config spreads them: a project doesn't inherit
// from the root config. Why: docs/implementation/development.md#the-load-of-a-test-run.

/** At most half the CPU threads on a developer's machine; CI keeps Vitest's default. */
export const workerLimit = process.env.CI ? {} : { maxWorkers: '50%' };

/** For the component tests: each worker is a Chromium renderer, which needs the most memory. */
export const browserWorkerLimit = process.env.CI ? {} : { maxWorkers: 2 };

/**
 * For tests that run in node: files share their workers instead of each starting one. A file that
 * calls `vi.mock` can't (another file may have loaded the module first) and goes into the isolated
 * project of its package.
 */
export const sharedWorkers = { ...workerLimit, isolate: false };
