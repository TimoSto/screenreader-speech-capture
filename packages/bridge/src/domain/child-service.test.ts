import { describe, expect, it } from 'vitest';
import {
  nextAfterCrash,
  reachability,
  RESTART_POLICY,
  ServiceRun,
  serviceSettings,
} from './child-service.js';
import { DEFAULT_CONFIG, mergeConfig, validatePatch } from './config/index.js';

describe('nextAfterCrash', () => {
  it('restarts with a growing delay: 1 s, 2 s, 4 s, 8 s', () => {
    const delays = [0, 1, 2, 3].map((before) => nextAfterCrash(before, 100));
    expect(delays).toEqual([
      { action: 'restart', crashesInRow: 1, delayMs: 1000 },
      { action: 'restart', crashesInRow: 2, delayMs: 2000 },
      { action: 'restart', crashesInRow: 3, delayMs: 4000 },
      { action: 'restart', crashesInRow: 4, delayMs: 8000 },
    ]);
  });

  it('fails on the 5th crash in a row', () => {
    expect(nextAfterCrash(4, 100)).toEqual({ action: 'fail', crashesInRow: 5 });
  });

  it('starts a new streak after a stable run', () => {
    expect(nextAfterCrash(4, RESTART_POLICY.stableMs)).toEqual({
      action: 'restart',
      crashesInRow: 1,
      delayMs: 1000,
    });
  });

  it('caps the delay', () => {
    const policy = { ...RESTART_POLICY, maxCrashesInRow: 100 };
    expect(nextAfterCrash(20, 0, policy)).toMatchObject({ delayMs: 30_000 });
  });
});

describe('reachability', () => {
  it('is the port while the service runs', () => {
    expect(reachability('playwright', { state: 'running', port: 3000 }, true)).toEqual({
      port: 3000,
    });
  });

  it('says why otherwise: disabled, or the state it is in', () => {
    expect(reachability('playwright', { state: 'stopped', port: 3000 }, false)).toEqual({
      unavailable: 'Playwright server is disabled',
    });
    expect(reachability('mcp', { state: 'starting', port: 8931 }, true)).toEqual({
      unavailable: 'Playwright MCP is not running (state: starting)',
    });
  });
});

describe('serviceSettings', () => {
  const config = mergeConfig(
    DEFAULT_CONFIG,
    validatePatch({
      playwright: { port: 3100, version: '1.66.0' },
      mcp: { port: 8900 },
    }),
  );

  it('runs the Playwright server in the configured version', () => {
    expect(serviceSettings('playwright', config)).toEqual({
      port: 3100,
      version: '1.66.0',
    });
  });

  it('runs MCP in the bundled version', () => {
    expect(serviceSettings('mcp', config)).toEqual({
      port: 8900,
      version: null,
    });
  });
});

describe('ServiceRun', () => {
  const active = { port: 3000, version: '1.2.3' };
  const fallback = { port: 4000, version: '9.9.9' };
  const idle = ServiceRun.idle();
  const starting = idle.start(active);
  const running = starting.running(1000);
  const crash = (run: ServiceRun, ...args: Parameters<ServiceRun['crashed']>) => {
    const result = run.crashed(...args);
    if (result === undefined) throw new Error(`a ${run.state} service cannot crash`);
    return result;
  };
  const crashed = (run: ServiceRun, now: number, code: number | null = 1) =>
    crash(run, code, 'exited with code 1', now);
  /** Crashes `times` in a row, with a restart after each but the last. */
  const crashedInARow = (times: number) => {
    let last = crashed(running, 1500);
    for (let n = 1; n < times; n++) last = crashed(last.run.restarted(active), 1500);
    return last;
  };

  it('is stopped with no counts, and reports the settings it would use', () => {
    expect(idle.status(fallback)).toEqual({
      state: 'stopped',
      version: '9.9.9',
      port: 4000,
      restarts: 0,
      exitCode: null,
      lastError: null,
    });
    expect(idle.startable).toBe(true);
    expect(idle.settled).toBe(true);
  });

  it('reports the settings of its run, not the ones now', () => {
    expect(starting.status(fallback)).toMatchObject({
      state: 'starting',
      version: '1.2.3',
      port: 3000,
    });
    expect(running.status(fallback)).toMatchObject({ state: 'running', version: '1.2.3' });
    expect(running.stopped().status(fallback)).toMatchObject({
      state: 'stopped',
      version: '9.9.9',
    });
  });

  describe('start', () => {
    it('begins the counts again when stopped', () => {
      const old = crashed(running, 2000).run.stopped();
      const next = old.start(active);
      expect(next.status(fallback)).toEqual({
        state: 'starting',
        version: '1.2.3',
        port: 3000,
        restarts: 0,
        exitCode: null,
        lastError: null,
      });
      expect(next.crashesInRow).toBe(0);
    });

    it('begins the counts again after giving up', () => {
      const { run } = crashedInARow(RESTART_POLICY.maxCrashesInRow);
      expect(run.state).toBe('failed');
      expect(run.startable).toBe(true);
      expect(run.start(active)).toMatchObject({
        state: 'starting',
        exitCode: null,
        lastError: null,
        crashesInRow: 0,
      });
    });

    it.each(['starting', 'running', 'crashed'] as const)(
      'leaves a service that is %s alone',
      (state) => {
        const run = { starting, running, crashed: crashed(running, 2000).run }[state];
        expect(run.startable).toBe(false);
        expect(run.start(fallback)).toBe(run);
      },
    );
  });

  describe('running', () => {
    it('remembers when the port opened', () => {
      expect(running).toMatchObject({ state: 'running', runningSince: 1000 });
      expect(running.settled).toBe(true);
    });

    it('is not settled before that', () => {
      expect(starting.settled).toBe(false);
    });
  });

  describe('crashed', () => {
    it('restarts after a delay, and counts the crash but not yet the restart', () => {
      const { run, decision } = crashed(running, 1500);
      expect(decision).toEqual({ action: 'restart', crashesInRow: 1, delayMs: 1000 });
      expect(run).toMatchObject({
        state: 'crashed',
        restarts: 0,
        exitCode: 1,
        lastError: 'exited with code 1',
        crashesInRow: 1,
        runningSince: null,
      });
      expect(run.settled).toBe(false);
    });

    it('records the exit code, or none, and the cause for the status', () => {
      const { run } = crash(running, null, 'port 3000 is already in use', 1500);
      expect(run).toMatchObject({ exitCode: null, lastError: 'port 3000 is already in use' });
    });

    it('replaces the last exit code and error with each crash', () => {
      const first = crashed(running, 1500).run;
      const second = crash(first.restarted(active), null, 'did not open the port', 1600).run;
      expect(second).toMatchObject({ exitCode: null, lastError: 'did not open the port' });
    });

    it('gives up at the limit, and says why', () => {
      const { run, decision } = crashedInARow(RESTART_POLICY.maxCrashesInRow);
      expect(decision).toEqual({
        action: 'fail',
        crashesInRow: RESTART_POLICY.maxCrashesInRow,
      });
      expect(run).toMatchObject({ state: 'failed', lastError: 'exited with code 1' });
      expect(run.settled).toBe(true);
    });

    it('ends the streak after a run of at least the stable time, and not one ms less', () => {
      const streak = crashedInARow(2).run.restarted(active);
      expect(streak.crashesInRow).toBe(2);
      const stable = RESTART_POLICY.stableMs;
      expect(crashed(streak.running(0), stable).run.crashesInRow).toBe(1);
      expect(crashed(streak.running(0), stable - 1).run.crashesInRow).toBe(3);
    });

    it('counts a crash before the port opened as a run of no time', () => {
      const streak = crashed(running, 1500).run;
      const { run } = crash(streak.restarted(active), 1, 'exited', 10 * RESTART_POLICY.stableMs);
      expect(run.crashesInRow).toBe(2);
    });

    it('forgets the time of the run, so a later crash cannot count it', () => {
      const first = crashed(running, 1500).run;
      expect(first.runningSince).toBeNull();
      const relaunched = first.restarted(active);
      expect(relaunched.runningSince).toBeNull();
      const { run } = crash(relaunched, 1, 'exited', 10 * RESTART_POLICY.stableMs);
      expect(run.crashesInRow).toBe(2);
    });

    it('takes a policy', () => {
      const policy = {
        baseDelayMs: 10,
        maxDelayMs: 10,
        stableMs: 100,
        maxCrashesInRow: 2,
        prepareMaxDelayMs: 10,
      };
      const first = crash(running, 1, 'x', 1500, policy);
      expect(first.decision).toEqual({ action: 'restart', crashesInRow: 1, delayMs: 10 });
      expect(crash(first.run.restarted(active), 1, 'x', 1500, policy).run.state).toBe('failed');
    });
  });

  describe('restarted', () => {
    it('counts the restart and starts again, keeping the last error and the streak', () => {
      const run = crashed(running, 1500).run.restarted(fallback);
      expect(run).toMatchObject({
        state: 'starting',
        restarts: 1,
        exitCode: 1,
        lastError: 'exited with code 1',
        crashesInRow: 1,
      });
      expect(run.status(active)).toMatchObject({ version: '9.9.9', port: 4000 });
    });
  });

  describe('stopped', () => {
    it('keeps what happened for the status until the next start', () => {
      const run = crashed(running, 1500).run.restarted(active).stopped();
      expect(run.status(fallback)).toEqual({
        state: 'stopped',
        version: '9.9.9',
        port: 4000,
        restarts: 1,
        exitCode: 1,
        lastError: 'exited with code 1',
      });
      expect(run.runningSince).toBeNull();
    });

    it('can stop from every state', () => {
      const states = [idle, starting, running, crashed(running, 1500).run];
      for (const run of states) expect(run.stopped().state).toBe('stopped');
    });
  });

  describe('a preparation', () => {
    const failPreparations = (times: number, from: ServiceRun = starting) => {
      let run = from;
      const delays: number[] = [];
      for (let n = 0; n < times; n++) {
        const result = run.prepareFailed('offline')!;
        delays.push(result.delayMs);
        run = n === times - 1 ? result.run : result.run.restarted(active);
      }
      return { run, delays };
    };

    it('that fails is tried again after a delay that doubles up to 10 min, never giving up', () => {
      const { run, delays } = failPreparations(12);
      expect(delays.slice(0, 5)).toEqual([1000, 2000, 4000, 8000, 16_000]);
      expect(delays.slice(-2)).toEqual([600_000, 600_000]);
      expect(run).toMatchObject({ state: 'crashed', lastError: 'offline', exitCode: null });
    });

    it('is waited for until it has failed as often as a service may crash', () => {
      expect(failPreparations(4).run.settled).toBe(false);
      expect(failPreparations(5).run.settled).toBe(true);
      // Nor during a later attempt, which may take as long as an install may.
      expect(failPreparations(5).run.restarted(active).settled).toBe(true);
      expect(failPreparations(5).run.restarted(active).prepared().settled).toBe(false);
    });

    it('keeps the crashes before it until it is stuck', () => {
      const again = crashed(running, 1500).run.restarted(active);
      expect(failPreparations(1, again).run.crashesInRow).toBe(1);
      expect(failPreparations(5, again).run.crashesInRow).toBe(0);
    });

    it('that succeeds, or a new start, ends the count', () => {
      const { run } = failPreparations(5);
      for (const next of [run.restarted(active).prepared(), run.stopped().start(active)]) {
        expect(next).toMatchObject({ prepareFailuresInRow: 0, prepareStuck: false });
      }
    });

    it('cannot fail in a service that is not starting', () => {
      for (const run of [idle, running, crashed(running, 1500).run]) {
        expect(run.prepareFailed('late')).toBeUndefined();
        expect(run.prepared()).toBe(run);
      }
    });
  });

  describe('an event that cannot happen in its state', () => {
    const runs = {
      stopped: idle,
      starting,
      running,
      crashed: crashed(running, 1500).run,
      failed: crashedInARow(RESTART_POLICY.maxCrashesInRow).run,
    };

    it.each(['stopped', 'running', 'crashed', 'failed'] as const)(
      'the port of a %s service does not make it running',
      (state) => expect(runs[state].running(5000)).toBe(runs[state]),
    );

    it.each(['stopped', 'starting', 'running', 'failed'] as const)(
      'a %s service has no restart waiting',
      (state) => expect(runs[state].restarted(active)).toBe(runs[state]),
    );

    it.each(['stopped', 'crashed', 'failed'] as const)(
      'a %s service has no process that could crash',
      (state) => expect(runs[state].crashed(1, 'late', 5000)).toBeUndefined(),
    );
  });

  it('never changes the run it was called on', () => {
    const before = { ...running };
    running.crashed(1, 'x', 5000);
    running.stopped();
    running.restarted(active);
    running.start(active);
    expect({ ...running }).toEqual(before);
  });
});
