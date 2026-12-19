import { describe, expect, it } from 'vitest';
import { FakeClock, FakeProcessRunner, MemoryLogger, settle } from '../../../test/fakes.js';
import { RESTART_POLICY, type RestartPolicy } from '../../domain/child-service.js';
import { READY_TIMEOUT_MS, SupervisedService } from './supervised-service.js';

function setup(
  configure: (runner: FakeProcessRunner) => void = () => undefined,
  policy?: RestartPolicy,
) {
  const runner = new FakeProcessRunner();
  configure(runner);
  const clock = new FakeClock();
  const logger = new MemoryLogger();
  const service = new SupervisedService({
    name: 'playwright',
    settings: { port: 3000, version: null },
    defaultVersion: '9.9.9',
    runner,
    clock,
    logger,
    ...(policy && { policy }),
  });
  /** Starts it and lets what needs no time happen. */
  const start = async () => {
    const settled = service.start();
    await clock.advance(0);
    return { settled };
  };
  return { service, runner, clock, logger, start };
}

describe('SupervisedService', () => {
  it('is running once the port answers', async () => {
    const { service, clock, logger, start } = setup();
    expect(service.status()).toMatchObject({ state: 'stopped', version: '9.9.9', port: 3000 });
    await start();
    await clock.advance(200);
    expect(service.status()).toMatchObject({ state: 'running', restarts: 0, lastError: null });
    expect(service.pid()).toBe(100);
    expect(logger.lines).toEqual([
      'info starting playwright 9.9.9',
      'info playwright running (0.0s)',
    ]);
  });

  it('waits for the port as long as before when the system time is set meanwhile', async () => {
    const { service, runner, clock, start } = setup((r) => (r.opensPort = false));
    await start();
    clock.jump(2 * READY_TIMEOUT_MS);
    await clock.advance(1000);
    expect(service.status().state).toBe('starting');
    runner.opensPort = true;
    await clock.advance(200);
    expect(service.status().state).toBe('running');
    expect(runner.processes).toHaveLength(1);
  });

  it('does nothing when started while running', async () => {
    const { service, runner, clock, start } = setup();
    await start();
    await clock.advance(200);
    await service.start();
    expect(runner.processes).toHaveLength(1);
  });

  it('restarts with a growing delay and gives up after 5 crashes in a row', async () => {
    const { service, clock, logger, start } = setup((runner) => {
      runner.opensPort = false;
      runner.onSpawn = (process) => process.end({ code: 3 });
    });
    const { settled } = await start();
    await clock.advance(60_000);
    await settled;
    expect(service.status()).toMatchObject({
      state: 'failed',
      restarts: 4,
      exitCode: 3,
      lastError: 'exited with code 3',
    });
    expect(logger.lines.filter((line) => line.includes('exited'))).toEqual([
      'error playwright exited with code 3, restart 1 in 1 s',
      'error playwright exited with code 3, restart 2 in 2 s',
      'error playwright exited with code 3, restart 3 in 4 s',
      'error playwright exited with code 3, restart 4 in 8 s',
      'error playwright exited with code 3, 5 crashes in a row: giving up. Restart the bridge to try again',
    ]);
  });

  it('starts the count again after a stable run', async () => {
    const { service, runner, clock, logger, start } = setup();
    await start();
    await clock.advance(200);
    runner.processes[0]!.end({ signal: 'SIGSEGV' });
    await clock.advance(1200);
    await clock.advance(RESTART_POLICY.stableMs);
    runner.processes[1]!.end({ code: 1 });
    await clock.advance(0);
    expect(logger.lines.at(-1)).toBe('error playwright exited with code 1, restart 2 in 1 s');
    expect(runner.processes[0]!.kills).toBe(1);
    expect(service.status().state).toBe('crashed');
    expect(service.pid()).toBeNull();
  });

  describe('a preparation that fails', () => {
    const offline = (runner: FakeProcessRunner) => {
      runner.failPrepare = new Error('npm failed');
    };

    it('is tried again without end, and recovers', async () => {
      const { service, runner, clock, logger, start } = setup(offline);
      await start();
      await clock.advance(60 * 60_000);
      expect(service.status()).toMatchObject({
        state: 'crashed',
        exitCode: null,
        lastError: 'could not be prepared: npm failed',
      });
      expect(logger.lines).toContain(
        'error playwright could not be prepared: npm failed, attempt 1, next in 1 s',
      );
      runner.failPrepare = undefined;
      await clock.advance(RESTART_POLICY.prepareMaxDelayMs + 200);
      expect(service.status().state).toBe('running');
    });

    it('releases start() at the 5th failure, and a later start() at once', async () => {
      const { service, runner, clock, start } = setup(offline);
      const settled = settle((await start()).settled);
      await clock.advance(14_999);
      expect(settled.done).toBe(false);
      await clock.advance(1);
      expect(settled.done).toBe(true);
      const again = settle(service.start());
      await clock.advance(0);
      expect(again.done).toBe(true);
      expect(runner.prepared).toHaveLength(5);
    });

    it('leaves a later crash its full budget once it was stuck', async () => {
      const { service, runner, clock, logger, start } = setup();
      runner.opensPort = false;
      await start();
      for (let crash = 0; crash < 4; crash++) {
        if (crash === 3) offline(runner);
        runner.processes.at(-1)!.end({ code: 1 });
        await clock.advance(30_000);
      }
      runner.failPrepare = undefined;
      runner.opensPort = true;
      // Long enough for the next attempt, too short to count as a stable run.
      await clock.advance(10_000);
      expect(service.status().state).toBe('running');
      runner.processes.at(-1)!.end({ code: 1 });
      await clock.advance(0);
      expect(logger.lines.at(-1)).toContain('exited with code 1, restart');
      expect(service.status().state).toBe('crashed');
    });

    it.each([
      ['a busy port', (runner: FakeProcessRunner) => void (runner.portHeld = true)],
      [
        'a spawn that throws',
        (runner: FakeProcessRunner) => void (runner.failSpawn = new Error('bad argument')),
      ],
    ])('leaves %s after it under the crash limit', async (_name, breakIt) => {
      const { service, runner, clock, start } = setup(offline);
      await start();
      await clock.advance(60_000);
      breakIt(runner);
      runner.failPrepare = undefined;
      await clock.advance(RESTART_POLICY.prepareMaxDelayMs);
      expect(service.status().state).toBe('failed');
    });

    it('is not tried again after stop(), and a new start() launches once', async () => {
      const { service, runner, clock, start } = setup(offline);
      await start();
      await service.stop();
      await clock.advance(60_000);
      expect(runner.prepared).toHaveLength(1);
      await start();
      expect(runner.prepared).toHaveLength(2);
    });
  });

  it('counts a spawn that throws as a crash', async () => {
    const { service, clock, start } = setup((runner) => {
      runner.failSpawn = new Error('bad argument');
    });
    await start();
    await clock.advance(60_000);
    expect(service.status()).toMatchObject({
      state: 'failed',
      restarts: 4,
      lastError: 'could not be started: bad argument',
    });
  });

  it('says why a process never started', async () => {
    const { service, clock, logger, start } = setup((runner) => {
      runner.opensPort = false;
      runner.onSpawn = (process) => process.end({ failure: 'spawn ENOENT' });
    });
    await start();
    expect(service.status().lastError).toBe('could not be started: spawn ENOENT');
    expect(logger.lines).toContain('error playwright could not be started: spawn ENOENT');
    expect(logger.lines).toContain('error playwright failed to start, restart 1 in 1 s');
    await clock.advance(0);
  });

  it('does not spawn while something else holds the port', async () => {
    const { service, runner, start } = setup((runner) => {
      runner.portHeld = true;
    });
    await start();
    expect(runner.processes).toHaveLength(0);
    expect(service.status().lastError).toContain('port 3000 is already in use');
  });

  it('kills a process that does not open its port in time', async () => {
    const { service, runner, clock, start } = setup((runner) => {
      runner.opensPort = false;
    });
    await start();
    await clock.advance(READY_TIMEOUT_MS - 1);
    expect(runner.processes[0]!.kills).toBe(0);
    await clock.advance(1 + 200);
    expect(runner.processes[0]!.kills).toBeGreaterThan(0);
    expect(service.status()).toMatchObject({
      state: 'crashed',
      lastError: 'did not open port 3000 in time',
    });
  });

  it('counts a process it cannot kill after the readiness timeout as a crash', async () => {
    const { service, runner, clock, logger, start } = setup((runner) => {
      runner.opensPort = false;
      runner.onSpawn = (process) => (process.stuck = true);
    });
    await start();
    await clock.advance(READY_TIMEOUT_MS + 200);
    expect(service.status()).toMatchObject({
      state: 'crashed',
      lastError: 'did not open port 3000 in time',
    });
    expect(logger.lines).toContain(
      'error playwright: could not end the process (pid 100), it may still be running',
    );
    // Its exit, if it ever comes, is not a second crash.
    runner.processes[0]!.end({ code: 1 });
    await clock.advance(0);
    expect(service.status().restarts).toBe(0);
    expect(logger.lines.filter((line) => line.includes('crashes in a row'))).toEqual([]);
  });

  it('says on stop that a process could not be ended', async () => {
    const { service, clock, logger, start } = setup((runner) => {
      runner.onSpawn = (process) => (process.stuck = true);
    });
    await start();
    await clock.advance(200);
    await service.stop();
    expect(service.status().state).toBe('stopped');
    expect(logger.lines).toEqual(
      expect.arrayContaining([
        'info playwright stopped',
        'error playwright: could not end the process (pid 100), it may still be running',
      ]),
    );
  });

  it('spawns nothing when stopped during the preparation', async () => {
    let done!: () => void;
    const { service, runner, clock, start } = setup((runner) => {
      runner.hold = new Promise(() => {});
      runner.winddown = new Promise((resolve) => (done = resolve));
    });
    const { settled } = await start();
    const stopped = settle(service.stop());
    await settled;
    expect(runner.prepared[0]!.aborted).toBe(true);
    // The preparation may still be ending what it runs.
    await clock.advance(0);
    expect(stopped.done).toBe(false);
    done();
    await clock.advance(0);
    expect(stopped.done).toBe(true);
    expect(runner.processes).toHaveLength(0);
    expect(service.status().state).toBe('stopped');
  });

  it('waits on stop until the rest of a crashed process is killed', async () => {
    let killed!: () => void;
    const { service, runner, clock, start } = setup();
    await start();
    runner.processes[0]!.holdKill = new Promise((resolve) => (killed = resolve));
    runner.processes[0]!.end({ code: 1 });
    await clock.advance(0);
    const stopped = settle(service.stop());
    await clock.advance(0);
    expect(stopped.done).toBe(false);
    killed();
    await clock.advance(0);
    expect(stopped.done).toBe(true);
  });

  it('does not restart when stopped during the delay', async () => {
    const { service, runner, clock, start } = setup();
    await start();
    runner.processes[0]!.end({ code: 1 });
    await clock.advance(0);
    await service.stop();
    await clock.advance(60_000);
    expect(runner.processes).toHaveLength(1);
    expect(service.status().state).toBe('stopped');
  });

  it('kills the process on stop, and a new start has fresh counts', async () => {
    const { service, runner, clock, logger, start } = setup();
    await start();
    runner.processes[0]!.end({ code: 1 });
    await clock.advance(1200);
    expect(service.status()).toMatchObject({ state: 'running', restarts: 1, exitCode: 1 });
    await service.stop();
    expect(runner.processes[1]!.kills).toBe(1);
    expect(logger.lines.at(-1)).toBe('info playwright stopped');
    await start();
    await clock.advance(200);
    expect(service.status()).toMatchObject({
      state: 'running',
      restarts: 0,
      exitCode: null,
      lastError: null,
    });
  });

  describe('what status() reports along the way', () => {
    it('is starting from the call of start() on', async () => {
      const { service, clock } = setup();
      const settled = service.start();
      expect(service.status()).toEqual({
        state: 'starting',
        version: '9.9.9',
        port: 3000,
        restarts: 0,
        exitCode: null,
        lastError: null,
      });
      expect(service.pid()).toBeNull();
      await clock.advance(200);
      await settled;
    });

    it('counts the restart only after the delay, and keeps the error after it', async () => {
      const { service, runner, clock, start } = setup();
      await start();
      runner.processes[0]!.end({ code: 1 });
      await clock.advance(0);
      expect(service.status()).toMatchObject({
        state: 'crashed',
        restarts: 0,
        exitCode: 1,
        lastError: 'exited with code 1',
      });
      await clock.advance(1000);
      expect(service.status()).toMatchObject({
        state: 'running',
        restarts: 1,
        exitCode: 1,
        lastError: 'exited with code 1',
      });
    });

    it('keeps the exit code and the error when stopped', async () => {
      const { service, runner, clock, start } = setup();
      await start();
      runner.processes[0]!.end({ code: 1 });
      await clock.advance(0);
      await service.stop();
      expect(service.status()).toMatchObject({
        state: 'stopped',
        exitCode: 1,
        lastError: 'exited with code 1',
      });
    });

    it('forgets the exit code and the error when started again after giving up', async () => {
      const { service, runner, clock, start } = setup((runner) => {
        runner.opensPort = false;
        runner.onSpawn = (process) => process.end({ code: 3 });
      });
      const { settled } = await start();
      await clock.advance(60_000);
      await settled;
      expect(service.status().state).toBe('failed');
      runner.opensPort = true;
      runner.onSpawn = undefined;
      await start();
      await clock.advance(200);
      expect(service.status()).toMatchObject({
        state: 'running',
        restarts: 0,
        exitCode: null,
        lastError: null,
      });
    });
  });

  describe('start() while a crash waits for its restart', () => {
    it('neither launches again nor resets the counts, and ends with the restart', async () => {
      const { service, runner, clock, start } = setup();
      await start();
      runner.processes[0]!.end({ code: 1 });
      await clock.advance(0);
      const second = settle(service.start());
      await clock.advance(0);
      expect(runner.processes).toHaveLength(1);
      expect(service.status()).toMatchObject({ state: 'crashed', exitCode: 1 });
      expect(second.done).toBe(false);
      await clock.advance(1000);
      expect(second.done).toBe(true);
      expect(runner.processes).toHaveLength(2);
      expect(service.status()).toMatchObject({ state: 'running', restarts: 1 });
    });

    it('does not release a waiter on a crash, only on running or giving up', async () => {
      const { runner, clock, start } = setup((runner) => {
        runner.opensPort = false;
        runner.onSpawn = (process) => process.end({ code: 3 });
      });
      const { settled } = await start();
      const waiting = settle(settled);
      await clock.advance(1000);
      expect(runner.processes.length).toBeGreaterThan(1);
      expect(waiting.done).toBe(false);
      await clock.advance(60_000);
      expect(waiting.done).toBe(true);
    });
  });

  describe('with its own restart policy', () => {
    const policy: RestartPolicy = {
      baseDelayMs: 1000,
      maxDelayMs: 30_000,
      stableMs: 5000,
      maxCrashesInRow: 2,
      prepareMaxDelayMs: 4000,
    };

    /** Runs, crashes at once, restarts after the delay and runs again. */
    async function afterOneCrash(ranMs: number) {
      const context = setup(undefined, policy);
      await context.start();
      context.runner.processes[0]!.end({ code: 1 });
      await context.clock.advance(0);
      expect(context.service.status().state).toBe('crashed');
      await context.clock.advance(1000);
      expect(context.service.status().state).toBe('running');
      await context.clock.advance(ranMs);
      context.runner.processes[1]!.end({ code: 1 });
      await context.clock.advance(0);
      return context.service.status().state;
    }

    it('gives up at its limit of crashes in a row', async () => {
      expect(await afterOneCrash(policy.stableMs - 1)).toBe('failed');
    });

    it('counts a run of exactly the stable time as the end of the streak', async () => {
      expect(await afterOneCrash(policy.stableMs)).toBe('crashed');
    });

    it('does not count the time before the port opened as a stable run', async () => {
      const { service, runner, clock, start } = setup((runner) => {
        runner.opensPort = false;
      }, policy);
      await start();
      await clock.advance(policy.stableMs + 1000);
      runner.processes[0]!.end({ code: 1 });
      await clock.advance(0);
      expect(service.status().state).toBe('crashed');
      await clock.advance(1000);
      await clock.advance(policy.stableMs + 1000);
      runner.processes[1]!.end({ code: 1 });
      await clock.advance(0);
      expect(service.status().state).toBe('failed');
    });
  });
});
