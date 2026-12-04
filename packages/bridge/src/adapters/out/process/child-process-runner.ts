import { spawn } from 'node:child_process';
import type { Logger } from '../../../application/ports/out/logger.js';
import type {
  ProcessExit,
  ProcessRunner,
  RunningProcess,
} from '../../../application/ports/out/process-runner.js';
import { portOpen } from '../../common/net/port-probe.js';
import { killTree, pipeLines, trackTree, treeSpawnOptions } from './process-tree.js';
import type { Command, Prepare } from './types.js';

interface ChildProcessRunnerOptions {
  prepare: Prepare;
  /** Log for the service's own output, under its prefix. */
  output: Logger;
  /** Variables of the bridge's environment the child doesn't inherit. */
  hiddenEnv?: readonly string[] | undefined;
}

function run(command: Command, { output, hiddenEnv }: ChildProcessRunnerOptions): RunningProcess {
  const env = { ...process.env };
  for (const name of hiddenEnv ?? []) delete env[name];
  const child = spawn(command.command, [...command.args], {
    ...treeSpawnOptions,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  trackTree(child);
  pipeLines(child, output);
  const exited = new Promise<ProcessExit>((resolve) => {
    child.once('exit', (code, signal) => resolve({ code, signal }));
    child.on('error', (error) => {
      // Without a pid it never started, and no `exit` follows.
      if (child.pid === undefined) resolve({ code: null, signal: null, failure: error.message });
      else output.warn(`process error: ${error.message}`);
    });
  });
  return { pid: child.pid ?? null, exited, kill: () => killTree(child) };
}

/** A child service as processes without a shell, whose whole tree `kill` ends. */
export function childProcessRunner(options: ChildProcessRunnerOptions): ProcessRunner {
  return {
    prepare: async (settings, signal) => {
      const command = await options.prepare(settings, signal);
      return () => run(command, options);
    },
    portOpen,
  };
}
