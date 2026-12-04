// The supervision on real processes; its rules are tested on fakes next to `SupervisedService`.
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SystemClock } from '../src/adapters/out/clock/system-clock.js';
import { childProcessRunner } from '../src/adapters/out/process/child-process-runner.js';
import { SupervisedService } from '../src/application/services/supervised-service.js';
import { MemoryLogger } from './fakes.js';
import { eventually, freePort } from './helpers.js';

const FAKE_SERVICE = path.resolve(import.meta.dirname, 'fixtures/fake-service.mjs');

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe('a supervised child process', () => {
  it('is restarted after it was killed from outside, and its children are gone', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'supervised-'));
    cleanups.push(() => rm(dir, { recursive: true, force: true }));
    const grandchildFile = path.join(dir, 'grandchild.pid');
    const serviceFile = path.join(dir, 'service.pid');
    const service = new SupervisedService({
      name: 'playwright',
      settings: { host: '127.0.0.1', port: await freePort(), version: null },
      defaultVersion: '9.9.9',
      runner: childProcessRunner({
        prepare: ({ port }) =>
          Promise.resolve({
            command: process.execPath,
            args: [
              FAKE_SERVICE,
              ...['--port', String(port)],
              ...['--grandchild', grandchildFile],
              ...['--pid', serviceFile],
            ],
          }),
        output: new MemoryLogger(),
      }),
      clock: new SystemClock(),
      logger: new MemoryLogger(),
      policy: { baseDelayMs: 10, maxDelayMs: 40, stableMs: 60_000, maxCrashesInRow: 5 },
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
});
