// Real child processes in tests. No bridge and no hooks, so a unit test can import it too.
import path from 'node:path';
import type { ListenSettings, Prepare } from '../src/adapters/common/process/service-launch.js';

/** Stands in for the Playwright server and Playwright MCP (see the file for its flags). */
export const FAKE_SERVICE = path.resolve(import.meta.dirname, 'fixtures/fake-service.mjs');

/** Whether a process with `pid` exists. */
export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Runs the fake service instead of installing one. `pidFile` gets its pid (`--pid`), `args` are
 * more flags, and `started` collects the settings of each start.
 */
export function fakeLaunch({
  pidFile,
  args = [],
  started,
}: {
  pidFile?: string | undefined;
  args?: readonly string[];
  started?: ListenSettings[];
} = {}): Prepare {
  return (settings) => {
    started?.push(settings);
    return Promise.resolve({
      command: process.execPath,
      args: [
        FAKE_SERVICE,
        ...['--host', settings.host, '--port', String(settings.port)],
        ...(pidFile === undefined ? [] : ['--pid', pidFile]),
        ...args,
      ],
    });
  };
}
