import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { PassThrough } from 'node:stream';
import type { ChildProcess } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { eventually } from '../../../../test/helpers.js';
import { MemoryLogger } from '../../../../test/fakes.js';
import { type Exec, killTree, pipeLines, ProcessTrees, treeSpawnOptions } from './process-tree.js';
import { alive } from '../../../../test/processes.js';

describe('pipeLines', () => {
  it('logs stdout lines as info and stderr lines as warn, split on any line break', async () => {
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    const output = new MemoryLogger();
    pipeLines({ stdout, stderr } as unknown as ChildProcess, output);
    stdout.end('one\r\ntwo\n');
    stderr.end('oops\n');
    await eventually(
      () => output.lines.length,
      (n) => n === 3,
    );
    expect(output.lines).toEqual(expect.arrayContaining(['info one', 'info two', 'warn oops']));
  });
});

describe('killTree', () => {
  it('resolves at once for a child without pid or one that has exited', async () => {
    await expect(killTree({ pid: undefined } as ChildProcess)).resolves.toBe('ended');
    const child = spawn(process.execPath, ['-e', ''], treeSpawnOptions);
    await once(child, 'exit');
    await expect(killTree(child)).resolves.toBe('ended');
  });

  it('kills the child and the processes it started', async () => {
    // The child starts a grandchild that ignores its parent's death, and prints its pid.
    const script = `
        const { spawn } = require('node:child_process');
        const g = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
        console.log(g.pid);
        setInterval(() => {}, 1000);
      `;
    const child = spawn(process.execPath, ['-e', script], {
      ...treeSpawnOptions,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const [chunk] = (await once(child.stdout, 'data')) as [Buffer];
    const grandchild = Number(chunk.toString().trim());
    expect(alive(grandchild)).toBe(true);

    await expect(killTree(child)).resolves.toBe('ended');

    expect(child.exitCode !== null || child.signalCode !== null).toBe(true);
    expect(
      await eventually(
        () => alive(grandchild),
        (a) => !a,
      ),
    ).toBe(false);
  });
});

describe('killTree on Windows', () => {
  it('runs taskkill /T /F for a running child', async () => {
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], treeSpawnOptions);
    const calls: string[][] = [];
    const exec: Exec = (file, args) => {
      calls.push([file, ...args]);
      child.kill('SIGKILL');
      return Promise.resolve({ ok: true, stdout: '' });
    };
    await killTree(child, { platform: 'win32', exec });
    expect(calls).toEqual([['taskkill', '/T', '/F', '/PID', String(child.pid)]]);
  });

  it('gives up without hanging when taskkill fails, and keeps the child tracked', async () => {
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], treeSpawnOptions);
    const exec: Exec = () => Promise.resolve({ ok: false, stdout: '' });
    const trees = new ProcessTrees();
    trees.track(child);
    const started = Date.now();
    await expect(
      killTree(child, { platform: 'win32', exec, exitTimeoutMs: 100, trees }),
    ).resolves.toBe('gave-up');
    expect(Date.now() - started).toBeLessThan(2000);
    // A forced exit still ends it.
    trees.killAllNow();
    await once(child, 'exit');
  });

  it('forgets a child it ended', async () => {
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], treeSpawnOptions);
    const trees = new ProcessTrees();
    trees.track(child);
    await expect(killTree(child, { trees })).resolves.toBe('ended');
    // Nothing left to end: no signal for a process that is gone.
    expect(() => trees.killAllNow()).not.toThrow();
  });
});

describe('ProcessTrees.killAllNow', () => {
  it('ends every tracked tree at once', async () => {
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], treeSpawnOptions);
    const trees = new ProcessTrees();
    trees.track(child);
    trees.killAllNow();
    await once(child, 'exit');
    // Windows has no signals: `taskkill` ends it with an exit code.
    if (process.platform !== 'win32') expect(child.signalCode).toBe('SIGKILL');
  });
});
