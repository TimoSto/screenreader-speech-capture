import { existsSync } from 'node:fs';
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Logger } from '../../../application/ports/out/logger.js';
import { isExactVersion } from './exact-version.js';
import type { RunCommand } from '../../../application/ports/out/run-command.js';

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
}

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
 * docs/usage/playwright-mcp.md#install). npm install scripts are off.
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

  await removeStaleTemps(cacheRoot, options.isAlive ?? processAlive);
  logger.info(`installing ${name} ${version} into ${dir}`);
  // Installed next to the target and renamed when complete, so an interrupted install leaves
  // no half-filled folder behind.
  const tmp = `${dir}.tmp-${process.pid}-${Date.now()}`;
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
    try {
      await rename(tmp, dir);
    } catch (error) {
      // Another bridge finished the same install first.
      if (!existsSync(installed)) throw error;
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
  return { dir, entry: installed };
}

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
 * Removes `<version>.tmp-<pid>-<time>` folders that an install left behind when it was killed
 * before its `finally` ran (a crash, a forced exit). A folder whose bridge (`pid`) still runs
 * stays: that install may be in progress.
 */
async function removeStaleTemps(cacheRoot: string, isAlive: (pid: number) => boolean) {
  let names: string[];
  try {
    names = await readdir(cacheRoot);
  } catch {
    return;
  }
  for (const name of names) {
    const match = /\.tmp-(\d+)-\d+$/.exec(name);
    if (!match) continue;
    const pid = Number(match[1]);
    if (pid === process.pid || isAlive(pid)) continue;
    await rm(path.join(cacheRoot, name), { recursive: true, force: true });
  }
}
