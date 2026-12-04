import { mkdtemp, readFile, rm } from 'node:fs/promises';
import net from 'node:net';
import { once } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryLogger } from '../../../../test/fakes.js';
import { eventually, freePort } from '../../../../test/helpers.js';
import type { RunningProcess } from '../../../application/ports/out/process-runner.js';
import { childProcessRunner } from './child-process-runner.js';
import type { Command } from './types.js';

const FAKE_SERVICE = path.resolve(
  import.meta.dirname,
  '../../../../test/fixtures/fake-service.mjs',
);

const processes: RunningProcess[] = [];
const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(processes.splice(0).map((child) => child.kill()));
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const fake = async (...args: string[]): Promise<Command> => ({
  command: process.execPath,
  args: [FAKE_SERVICE, '--port', String(await freePort()), ...args],
});

async function run(command: Command, hiddenEnv?: readonly string[]) {
  const output = new MemoryLogger();
  const runner = childProcessRunner({
    prepare: () => Promise.resolve(command),
    output,
    hiddenEnv,
  });
  const spawn = await runner.prepare(
    { host: '127.0.0.1', port: 1, version: '1' },
    new AbortController().signal,
  );
  const child = spawn();
  processes.push(child);
  return { runner, child, output };
}

const printed = (output: MemoryLogger, text: string) =>
  eventually(
    () => output.lines.join('\n'),
    (lines) => lines.includes(text),
  );

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe('childProcessRunner', () => {
  it("writes the child's output to the log", async () => {
    const { output, child } = await run(await fake());
    await printed(output, 'info Listening on');
    await printed(output, 'warn fake service warming up');
    expect(child.pid).toEqual(expect.any(Number));
  });

  it("keeps the hidden variables of the bridge's environment from the child", async () => {
    process.env.SR_TEST_HIDDEN = 'secret';
    process.env.SR_TEST_SHOWN = 'shown';
    try {
      const hidden = await run(await fake('--print-env', 'SR_TEST_HIDDEN'), ['SR_TEST_HIDDEN']);
      const shown = await run(await fake('--print-env', 'SR_TEST_SHOWN'), ['SR_TEST_HIDDEN']);
      await printed(hidden.output, 'SR_TEST_HIDDEN unset');
      await printed(shown.output, 'SR_TEST_SHOWN=shown');
    } finally {
      delete process.env.SR_TEST_HIDDEN;
      delete process.env.SR_TEST_SHOWN;
    }
  });

  it('reports the exit code', async () => {
    const { child } = await run(await fake('--exit', '3'));
    await expect(child.exited).resolves.toEqual({ code: 3, signal: null });
  });

  it('says why a program that does not exist never started', async () => {
    const { child } = await run({ command: 'sr-no-such-program', args: [] });
    await expect(child.exited).resolves.toMatchObject({
      failure: expect.stringContaining('ENOENT') as string,
    });
    expect(child.pid).toBeNull();
  });

  it('throws at once for a command that cannot be spawned', async () => {
    await expect(run({ command: process.execPath, args: ['\0'] })).rejects.toThrow();
  });

  it('kills the whole process tree', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'runner-'));
    dirs.push(dir);
    const pidFile = path.join(dir, 'grandchild.pid');
    const { child, output } = await run(await fake('--grandchild', pidFile));
    await printed(output, 'info Listening on');
    const grandchild = Number(await readFile(pidFile, 'utf8'));
    expect(alive(grandchild)).toBe(true);

    await child.kill();

    await eventually(
      () => alive(grandchild),
      (isAlive) => !isAlive,
    );
    expect(alive(grandchild)).toBe(false);
  });

  it('tells whether a port is open', async () => {
    const server = net.createServer().listen(0, '127.0.0.1');
    await once(server, 'listening');
    const { port } = server.address() as net.AddressInfo;
    const { runner } = await run(await fake());
    try {
      await expect(runner.portOpen('127.0.0.1', port)).resolves.toBe(true);
    } finally {
      server.close();
    }
  });
});
