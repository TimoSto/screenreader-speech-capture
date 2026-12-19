import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MemoryLogger } from '../../../../test/fakes.js';
import type { RunCommand, RunOptions } from '../../common/process/run-command.js';
import { ensureNpmPackage } from './npm-package.js';

let cacheRoot: string;
beforeEach(async () => {
  cacheRoot = await mkdtemp(path.join(os.tmpdir(), 'npm-package-'));
});
afterEach(() => rm(cacheRoot, { recursive: true, force: true }));

interface Call {
  command: string;
  args: readonly string[];
  options: RunOptions | undefined;
}

/** A fake `npm install` that writes `<cwd>/node_modules/<name>/<entry>` unless told not to. */
function fakeNpm(behaviour: { install?: boolean; fail?: Error } = {}) {
  const calls: Call[] = [];
  const run: RunCommand = async (command, args, options) => {
    calls.push({ command, args, options });
    if (behaviour.fail) throw behaviour.fail;
    if (behaviour.install === false) return;
    const spec = args.at(-1)!;
    const name = spec.slice(0, spec.lastIndexOf('@'));
    const dir = path.join(options!.cwd!, 'node_modules', ...name.split('/'));
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'cli.js'), '');
  };
  return { run, calls };
}

const options = (run: RunCommand, extra: object = {}) => ({
  name: '@scope/tool',
  version: '1.2.3',
  cacheRoot,
  entry: 'cli.js',
  run,
  logger: new MemoryLogger(),
  ...extra,
});

describe('ensureNpmPackage', () => {
  it('installs into <cacheRoot>/<version> with scripts off, and leaves no temp folder', async () => {
    const { run, calls } = fakeNpm();
    const pkg = await ensureNpmPackage(options(run, { platform: 'linux' }));
    const dir = path.join(cacheRoot, '1.2.3');
    expect(pkg).toEqual({ dir, entry: path.join(dir, 'node_modules', '@scope', 'tool', 'cli.js') });
    expect(existsSync(pkg.entry)).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.command).toBe('npm');
    expect(calls[0]!.args).toEqual([
      'install',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '@scope/tool@1.2.3',
    ]);
    expect(calls[0]!.options?.shell).toBe(false);
    expect(await readdir(cacheRoot)).toEqual(['1.2.3']);
  });

  it('runs npm through the shell on Windows (npm.cmd)', async () => {
    const { run, calls } = fakeNpm();
    await ensureNpmPackage(options(run, { platform: 'win32' }));
    expect(calls[0]!.options?.shell).toBe(true);
  });

  it('does not run npm again for a version that is installed', async () => {
    const { run, calls } = fakeNpm();
    await ensureNpmPackage(options(run));
    await ensureNpmPackage(options(run));
    expect(calls).toHaveLength(1);
  });

  it('passes the abort signal on', async () => {
    const { run, calls } = fakeNpm();
    const signal = new AbortController().signal;
    await ensureNpmPackage(options(run, { signal }));
    expect(calls[0]!.options?.signal).toBe(signal);
  });

  it.each(['latest', '^1.2.3', '1.2.3 && calc'])(
    'rejects the version %j before running anything',
    async (version) => {
      const { run, calls } = fakeNpm();
      await expect(ensureNpmPackage(options(run, { version }))).rejects.toThrow(/Invalid/);
      expect(calls).toEqual([]);
    },
  );

  it('fails when npm did not produce the entry, leaving nothing behind', async () => {
    const { run } = fakeNpm({ install: false });
    await expect(ensureNpmPackage(options(run))).rejects.toThrow(
      'npm did not install @scope/tool 1.2.3',
    );
    expect(await readdir(cacheRoot)).toEqual([]);
  });

  it('removes the temp folder when npm fails', async () => {
    const { run } = fakeNpm({ fail: new Error('npm exited with code 1') });
    await expect(ensureNpmPackage(options(run))).rejects.toThrow('npm exited with code 1');
    expect(await readdir(cacheRoot)).toEqual([]);
  });

  it('accepts an install another bridge finished first', async () => {
    const { run: install } = fakeNpm();
    // While this install runs, "another bridge" completes the same version.
    const racing: RunCommand = async (command, args, opts) => {
      await install(command, args, opts);
      await install(command, args, { ...opts, cwd: path.join(cacheRoot, '1.2.3') });
    };
    const pkg = await ensureNpmPackage(options(racing));
    expect(existsSync(pkg.entry)).toBe(true);
    expect(await readdir(cacheRoot)).toEqual(['1.2.3']);
  });

  it('removes temp folders of dead installs and keeps those of live ones', async () => {
    const dead = path.join(cacheRoot, '1.2.3.tmp-111-5');
    const live = path.join(cacheRoot, '1.2.3.tmp-222-5');
    await mkdir(dead);
    await mkdir(live);
    const { run } = fakeNpm();

    await ensureNpmPackage(options(run, { isAlive: (pid: number) => pid === 222 }));

    expect(existsSync(dead)).toBe(false);
    expect(existsSync(live)).toBe(true);
  });

  const fsError = (code: string) => Object.assign(new Error(`${code}: rename`), { code });
  const version = () => path.join(cacheRoot, '1.2.3');
  /** A version folder that is there but lacks the entry file. */
  const damage = async () => {
    await mkdir(path.join(version(), 'node_modules'), { recursive: true });
    await writeFile(path.join(version(), 'left-over'), '');
  };
  /** `rename` that fails with `code` for the first `times` calls `when` picks. */
  const failingRename = (code: string, times: number, when: (from: string) => boolean) => {
    let left = times;
    return (from: string, to: string) => {
      if (when(from) && left > 0) {
        left--;
        return Promise.reject(fsError(code));
      }
      return rename(from, to);
    };
  };
  const isNewInstall = (from: string) => from !== version() && !from.endsWith('-old');

  it('replaces a version folder that lacks the entry', async () => {
    await damage();
    const { run } = fakeNpm();
    const pkg = await ensureNpmPackage(options(run));
    expect(existsSync(pkg.entry)).toBe(true);
    expect(existsSync(path.join(version(), 'left-over'))).toBe(false);
    expect(await readdir(cacheRoot)).toEqual(['1.2.3']);
  });

  it('keeps an install that appears while it sets the damaged folder aside', async () => {
    await damage();
    const { run, calls } = fakeNpm();
    // "Another bridge" completes the version just before this one moves the folder away.
    const move = async (from: string, to: string) => {
      if (from === version()) await run('npm', ['@scope/tool@1.2.3'], { cwd: version() });
      return rename(from, to);
    };
    const pkg = await ensureNpmPackage(options(run, { fs: { rename: move } }));
    expect(existsSync(pkg.entry)).toBe(true);
    expect(existsSync(path.join(version(), 'left-over'))).toBe(true);
    expect(calls).toHaveLength(2);
    expect(await readdir(cacheRoot)).toEqual(['1.2.3']);
  });

  it.each(['EPERM', 'EACCES', 'EBUSY'])('retries the rename after %s', async (code) => {
    const { run, calls } = fakeNpm();
    const move = failingRename(code, 2, isNewInstall);
    const pkg = await ensureNpmPackage(
      options(run, { fs: { rename: move }, renameDelaysMs: [0, 0] }),
    );
    expect(existsSync(pkg.entry)).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it('gives up the rename after its last delay', async () => {
    const { run } = fakeNpm();
    const move = failingRename('EPERM', 3, isNewInstall);
    await expect(
      ensureNpmPackage(options(run, { fs: { rename: move }, renameDelaysMs: [0, 0] })),
    ).rejects.toThrow('EPERM');
    expect(await readdir(cacheRoot)).toEqual([]);
  });

  it('does not retry another rename error', async () => {
    const { run } = fakeNpm();
    const move = failingRename('ENOSPC', 1, isNewInstall);
    await expect(
      ensureNpmPackage(options(run, { fs: { rename: move }, renameDelaysMs: [0] })),
    ).rejects.toThrow('ENOSPC');
  });

  it('stops waiting for a rename retry when aborted', async () => {
    const { run } = fakeNpm();
    const abort = new AbortController();
    const move = () => {
      setImmediate(() => abort.abort());
      return Promise.reject(fsError('EPERM'));
    };
    await expect(
      ensureNpmPackage(
        options(run, {
          fs: { rename: move },
          renameDelaysMs: [60_000],
          signal: abort.signal,
        }),
      ),
    ).rejects.toThrow(/abort/i);
  });

  it('tries again to move a damaged folder that was held', async () => {
    await damage();
    const { run } = fakeNpm();
    // As on Windows: the folder in the way gives EPERM, and so does moving it while it is held.
    let held = 1;
    const move = (from: string, to: string) => {
      const inTheWay = isNewInstall(from) && existsSync(version());
      if (inTheWay || (from === version() && held-- > 0)) return Promise.reject(fsError('EPERM'));
      return rename(from, to);
    };
    const pkg = await ensureNpmPackage(options(run, { fs: { rename: move }, renameDelaysMs: [0] }));
    expect(existsSync(pkg.entry)).toBe(true);
    expect(existsSync(path.join(version(), 'left-over'))).toBe(false);
  });

  it('retries when the folder in the way is gone by the next attempt', async () => {
    const { run } = fakeNpm();
    const move = failingRename('ENOTEMPTY', 1, isNewInstall);
    const pkg = await ensureNpmPackage(options(run, { fs: { rename: move }, renameDelaysMs: [0] }));
    expect(existsSync(pkg.entry)).toBe(true);
  });

  it('says so and fails when the damaged folder cannot be moved away', async () => {
    await damage();
    const { run } = fakeNpm();
    const logger = new MemoryLogger();
    const move = failingRename('EPERM', 9, (from) => from === version());
    await expect(
      ensureNpmPackage(options(run, { logger, fs: { rename: move }, renameDelaysMs: [0] })),
    ).rejects.toThrow();
    expect(logger.lines.join('\n')).toContain('could not move the damaged folder');
  });

  it('only warns about folders it cannot remove', async () => {
    await mkdir(path.join(cacheRoot, '1.2.3.tmp-111-5'));
    await damage();
    const { run } = fakeNpm();
    const logger = new MemoryLogger();
    const remove = () => Promise.reject(fsError('EPERM'));
    const pkg = await ensureNpmPackage(
      options(run, { logger, fs: { rm: remove }, isAlive: () => false }),
    );
    expect(existsSync(pkg.entry)).toBe(true);
    expect(logger.lines.filter((line) => line.includes('could not remove'))).not.toHaveLength(0);
  });
});
