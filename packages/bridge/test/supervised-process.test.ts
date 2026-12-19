// The supervision on real processes; its rules are tested on fakes next to `SupervisedService`.
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SystemClock } from '../src/adapters/out/clock/system-clock.js';
import { childProcessRunner } from '../src/adapters/out/process/child-process-runner.js';
import { ProcessTrees } from '../src/adapters/out/process/process-tree.js';
import { runCommand } from '../src/adapters/out/process/run-command.js';
import { SupervisedService } from '../src/application/services/supervised-service.js';
import { MemoryLogger } from './fakes.js';
import { eventually, freePort } from './helpers.js';
import { alive, fakeLaunch } from './processes.js';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

describe('a supervised child process', () => {
  it('is restarted after it was killed from outside, and its children are gone', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'supervised-'));
    cleanups.push(() => rm(dir, { recursive: true, force: true }));
    const grandchildFile = path.join(dir, 'grandchild.pid');
    const serviceFile = path.join(dir, 'service.pid');
    const service = new SupervisedService({
      name: 'playwright',
      settings: { port: await freePort(), version: null },
      defaultVersion: '9.9.9',
      runner: childProcessRunner({
        prepare: fakeLaunch({ pidFile: serviceFile, args: ['--grandchild', grandchildFile] }),
        output: new MemoryLogger(),
        trees: new ProcessTrees(),
      }),
      clock: new SystemClock(),
      logger: new MemoryLogger(),
      policy: {
        baseDelayMs: 10,
        maxDelayMs: 40,
        stableMs: 60_000,
        maxCrashesInRow: 5,
        prepareMaxDelayMs: 40,
      },
      probeIntervalMs: 10,
    });
    cleanups.push(() => service.stop());
    await service.start();
    const grandchild = Number(await readFile(grandchildFile, 'utf8'));

    process.kill(Number(await readFile(serviceFile, 'utf8')), 'SIGKILL');

    await eventually(
      () => service.status(),
      (status) => status.state === 'running' && status.restarts === 1,
    );
    expect(service.status()).toMatchObject({ state: 'running', restarts: 1 });
    expect(alive(grandchild)).toBe(false);
  });

  it('has ended an install that was still running, and what it started, once stopped', async () => {
    const output = new MemoryLogger();
    // Stands in for an install: it starts a process of its own and doesn't end on SIGTERM.
    const script = `
      const { spawn } = require('node:child_process');
      process.on('SIGTERM', () => {});
      const child = spawn(process.execPath, ['-e', "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)"], { stdio: 'ignore' });
      console.log('pids ' + process.pid + ' ' + child.pid);
      setInterval(() => {}, 1000);
    `;
    const service = new SupervisedService({
      name: 'playwright',
      settings: { port: await freePort(), version: null },
      defaultVersion: '9.9.9',
      runner: childProcessRunner({
        prepare: async (_settings, signal) => {
          await runCommand(output, new ProcessTrees())(process.execPath, ['-e', script], {
            signal,
          });
          throw new Error('the install was meant to be stopped');
        },
        output,
        trees: new ProcessTrees(),
      }),
      clock: new SystemClock(),
      logger: new MemoryLogger(),
    });
    void service.start();
    const line = await eventually(
      () => output.lines.find((text) => text.startsWith('info pids ')),
      (found) => found !== undefined,
    );
    const pids = line!.split(' ').slice(2).map(Number);
    cleanups.push(() => {
      for (const pid of pids) if (alive(pid)) process.kill(pid, 'SIGKILL');
      return Promise.resolve();
    });

    await service.stop();

    // The grandchild is not ours to wait for: the system may take a moment to reap it. Well within
    // the grace period before `SIGKILL`, so a stop that doesn't wait for the kill fails here.
    await eventually(
      () => pids.filter(alive),
      (left) => left.length === 0,
      1_000,
    );
    expect(pids.filter(alive)).toEqual([]);
  }, 20_000);
});
