import { existsSync } from 'node:fs';
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import type { Logger } from '../../../application/ports/out/logger.js';
import { isExactVersion } from './exact-version.js';
import type { RunCommand } from '../../common/process/run-command.js';

interface EnsureNpmPackageOptions {
  /** npm package name. A constant, never from the config: it goes on a command line. */
  name: string;
  version: string;
  /** One folder per version below it. */
  cacheRoot: string;
  /** File inside the package that shows the install is complete, for example `cli.js`. */
  entry: string;
  run: RunCommand;
  logger: Logger;
  signal?: AbortSignal;
  platform?: NodeJS.Platform;
  /** Whether a process with this pid runs (tests). */
  isAlive?: (pid: number) => boolean;
  /** Waits between the attempts to rename the new install into place (tests). */
  renameDelaysMs?: readonly number[];
  /** Replaces single file system calls (tests). */
  fs?: Partial<Files>;
}

interface Files {
  rename: (from: string, to: string) => Promise<void>;
  rm: (dir: string) => Promise<void>;
}

const FILES: Files = {
  rename,
  // The retries are for files a virus scanner holds for a moment.
  rm: (dir) => rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }),
};

const RENAME_DELAYS_MS: readonly number[] = [100, 300, 1000, 3000];

/**
 * Renames worth another try. Windows answers the first three while something, such as a virus
 * scanner, holds a file in the folder; `ENOTEMPTY` and `EEXIST` say a folder is in the way, which
 * another bridge may just be replacing.
 */
const RETRY_CODES = new Set(['EPERM', 'EACCES', 'EBUSY', 'ENOTEMPTY', 'EEXIST']);

export interface NpmPackage {
  /** `<cacheRoot>/<version>`, the folder with `node_modules`. */
  readonly dir: string;
  /** Path of `entry`. */
  readonly entry: string;
}

const entryOf = (dir: string, name: string, entry: string) =>
  path.join(dir, 'node_modules', ...name.split('/'), entry);

/**
 * Makes sure `<name>@<version>` is installed into `<cacheRoot>/<version>` (once per version,
 * docs/usage/playwright-server.md#install). npm install scripts are off.
 */
export async function ensureNpmPackage(options: EnsureNpmPackageOptions): Promise<NpmPackage> {
  const { name, version, cacheRoot, entry, run, logger, signal } = options;
  // The config checks this already. Checked again because the version goes onto a shell command
  // line on Windows.
  if (!isExactVersion(version)) {
    throw new Error(`Invalid ${name} version ${JSON.stringify(version)}`);
  }
  const dir = path.join(cacheRoot, version);
  const installed = entryOf(dir, name, entry);
  if (existsSync(installed)) return { dir, entry: installed };

  const files: Files = { ...FILES, ...options.fs };
  await removeStaleTemps(cacheRoot, options.isAlive ?? processAlive, files, logger);
  logger.info(`installing ${name} ${version} into ${dir}`);
  // Installed next to the target and renamed when complete, so an interrupted install leaves
  // no half-filled folder behind.
  const tmp = tempFolder(dir);
  try {
    await mkdir(tmp, { recursive: true });
    await writeFile(path.join(tmp, 'package.json'), '{ "private": true }\n');
    // No path on the command line: `cwd` selects the folder, so only fixed words and the
    // checked version reach the shell.
    await run(
      'npm',
      ['install', '--ignore-scripts', '--no-audit', '--no-fund', `${name}@${version}`],
      {
        cwd: tmp,
        shell: (options.platform ?? process.platform) === 'win32',
        ...(signal ? { signal } : {}),
      },
    );
    if (!existsSync(entryOf(tmp, name, entry))) {
      throw new Error(`npm did not install ${name} ${version}`);
    }
    await moveIntoPlace(tmp, dir, installed, files, options);
  } finally {
    await removeFolder(tmp, files, logger);
  }
  return { dir, entry: installed };
}

/**
 * Renames the new install `tmp` to `dir`. A `dir` without the entry file is a damaged install
 * (a virus scanner, a partial delete) and is moved out of the way first. Another bridge that
 * shares the cache may finish the same version at any moment: its install is kept.
 */
async function moveIntoPlace(
  tmp: string,
  dir: string,
  installed: string,
  files: Files,
  options: EnsureNpmPackageOptions,
): Promise<void> {
  const delays = options.renameDelaysMs ?? RENAME_DELAYS_MS;
  let waits = 0;
  let movedAside = false;
  for (;;) {
    try {
      await files.rename(tmp, dir);
      return;
    } catch (error) {
      if (existsSync(installed)) return;
      if (!movedAside && existsSync(dir)) {
        movedAside = await moveAside(dir, installed, files, options.logger);
        if (movedAside) continue;
      }
      const delay = delays[waits++];
      const { code = '' } = error as NodeJS.ErrnoException;
      if (delay === undefined || !RETRY_CODES.has(code)) throw error;
      await sleep(delay, undefined, options.signal ? { signal: options.signal } : {});
    }
  }
}

/**
 * Renames the damaged `dir` away and removes it: never removed in place, where it could be the
 * install another bridge has just put there. `false` if it could not be moved.
 */
async function moveAside(
  dir: string,
  installed: string,
  files: Files,
  logger: Logger,
): Promise<boolean> {
  const aside = tempFolder(dir, '-old');
  try {
    await files.rename(dir, aside);
  } catch (error) {
    logger.warn(`could not move the damaged folder ${dir}: ${errorMessage(error)}`);
    return false;
  }
  // Complete after all: another bridge finished between the check and the move. Put it back.
  if (existsSync(path.join(aside, path.relative(dir, installed)))) {
    try {
      await files.rename(aside, dir);
      return true;
    } catch (error) {
      logger.warn(`could not put ${dir} back: ${errorMessage(error)}`);
    }
  }
  await removeFolder(aside, files, logger);
  return true;
}

/** Removes a folder that is in nobody's way: a failure is no reason to fail the install. */
async function removeFolder(folder: string, files: Files, logger: Logger): Promise<void> {
  try {
    await files.rm(folder);
  } catch (error) {
    logger.warn(`could not remove ${folder}: ${errorMessage(error)}`);
  }
}

/** A folder next to `dir` that `removeStaleTemps` recognises once this bridge is gone. */
const tempFolder = (dir: string, suffix: '' | '-old' = '') =>
  `${dir}.tmp-${process.pid}-${Date.now()}${suffix}`;
const TEMP_FOLDER = /\.tmp-(\d+)-\d+(-old)?$/;

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: it exists, we just may not signal it.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * Removes `<version>.tmp-<pid>-<time>[-old]` folders that an install left behind when it was killed
 * before its `finally` ran (a crash, a forced exit). A folder whose bridge (`pid`) still runs
 * stays: that install may be in progress.
 */
async function removeStaleTemps(
  cacheRoot: string,
  isAlive: (pid: number) => boolean,
  files: Files,
  logger: Logger,
) {
  let names: string[];
  try {
    names = await readdir(cacheRoot);
  } catch {
    return;
  }
  for (const name of names) {
    const match = TEMP_FOLDER.exec(name);
    if (!match) continue;
    const pid = Number(match[1]);
    if (pid === process.pid || isAlive(pid)) continue;
    await removeFolder(path.join(cacheRoot, name), files, logger);
  }
}
