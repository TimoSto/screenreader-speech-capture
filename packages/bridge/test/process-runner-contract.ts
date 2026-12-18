// What the `ProcessRunner` port promises, run against its adapter on real processes and against the
// fake the service tests use, so the fake can't drift from the adapter.
import { expect, it } from 'vitest';
import type { ProcessRunner, RunningProcess } from '../src/application/ports/out/process-runner.js';
import { eventually } from './helpers.js';

/** What the program a runner prepares does. */
export type Program = 'runs' | 'exits with 3' | 'cannot start' | 'is still installing';

export interface Subject {
  runner(program: Program): ProcessRunner;
  /** A port nothing else listens on: where the program that `runs` listens. */
  port: number;
}

export function processRunnerContract(setup: () => Promise<Subject>): void {
  async function start(subject: Subject, program: Program): Promise<RunningProcess> {
    const spawn = await subject
      .runner(program)
      .prepare({ port: subject.port, version: '1' }, new AbortController().signal);
    return spawn();
  }

  it('starts a process that runs until it is killed', async () => {
    const subject = await setup();
    const runner = subject.runner('runs');
    const spawn = await runner.prepare(
      { port: subject.port, version: '1' },
      new AbortController().signal,
    );
    const child = spawn();
    expect(child.pid).toEqual(expect.any(Number));
    let ended = false;
    void child.exited.then(() => (ended = true));
    // Once it listens, it has had the time to end on its own.
    await eventually(
      () => runner.portOpen(subject.port),
      (open) => open,
    );
    expect(ended).toBe(false);
    await expect(child.kill()).resolves.toBe('ended');
    await expect(child.exited).resolves.toBeDefined();
    // Again, on a process that has ended.
    await expect(child.kill()).resolves.toBe('ended');
  });

  it('says how a process ended on its own', async () => {
    const child = await start(await setup(), 'exits with 3');
    await expect(child.exited).resolves.toEqual({ code: 3, signal: null });
    await expect(child.kill()).resolves.toBe('ended');
  });

  it('has no pid for a process that never started, and says why', async () => {
    const child = await start(await setup(), 'cannot start');
    expect(child.pid).toBeNull();
    await expect(child.exited).resolves.toEqual({
      code: null,
      signal: null,
      failure: expect.any(String) as string,
    });
    await expect(child.kill()).resolves.toBe('ended');
  });

  it('settles a preparation that is aborted', async () => {
    const subject = await setup();
    const controller = new AbortController();
    const reason = new Error('stopped');
    const prepared = subject
      .runner('is still installing')
      .prepare({ port: subject.port, version: '1' }, controller.signal);
    controller.abort(reason);
    // The port promises no outcome, only that stopping, which waits for this, gets an end.
    await prepared.catch(() => undefined);
  });

  it('says whether the port of a process is open', async () => {
    const subject = await setup();
    const runner = subject.runner('runs');
    await expect(runner.portOpen(subject.port)).resolves.toBe(false);
    const child = (
      await runner.prepare({ port: subject.port, version: '1' }, new AbortController().signal)
    )();
    await eventually(
      () => runner.portOpen(subject.port),
      (open) => open,
    );
    await child.kill();
    await eventually(
      () => runner.portOpen(subject.port),
      (open) => !open,
    );
  });
}
