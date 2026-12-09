import { spawn } from 'node:child_process';
import type { Logger } from '../../../application/ports/out/logger.js';
import type {
  ProcessExit,
  ProcessRunner,
  RunningProcess,
} from '../../../application/ports/out/process-runner.js';
import { CHILD_HOST } from '../../common/net/child-host.js';
import { portOpen } from './port-probe.js';
import { childEnv, killTree, pipeLines, ProcessTrees, treeSpawnOptions } from './process-tree.js';
import type { Command, Prepare } from '../../../application/ports/out/service-launch.js';

interface ChildProcessRunnerOptions {
  prepare: Prepare;
  /** Log for the service's own output, under its prefix. */
  output: Logger;
  /** Variables of the bridge's environment the child doesn't inherit. */
  hiddenEnv?: readonly string[] | undefined;
  /** Where the children are tracked for a forced exit. Default: its own, unshared. */
  trees?: ProcessTrees | undefined;
}

function run(
  command: Command,
  { output, hiddenEnv, trees = new ProcessTrees() }: ChildProcessRunnerOptions,
): RunningProcess {
  const child = spawn(command.command, [...command.args], {
    ...treeSpawnOptions,
    env: childEnv(hiddenEnv),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  trees.track(child);
  pipeLines(child, output);
  const exited = new Promise<ProcessExit>((resolve) => {
    child.once('exit', (code, signal) => resolve({ code, signal }));
    child.on('error', (error) => {
      // Without a pid it never started, and no `exit` follows.
      if (child.pid === undefined) resolve({ code: null, signal: null, failure: error.message });
      else output.warn(`process error: ${error.message}`);
    });
  });
  return { pid: child.pid ?? null, exited, kill: () => killTree(child, { trees }) };
}

/**
 * Runs a child service as processes without a shell. `kill` ends the whole process tree. The one
 * home of where a child listens: the program gets {@link CHILD_HOST} to bind to, and the port is
 * probed there (docs/implementation/decisions.md#the-bridge-is-the-single-way-in).
 */
export function childProcessRunner(options: ChildProcessRunnerOptions): ProcessRunner {
  return {
    prepare: async (settings, signal) => {
      const command = await options.prepare({ ...settings, host: CHILD_HOST }, signal);
      return () => run(command, options);
    },
    portOpen: (port) => portOpen(CHILD_HOST, port),
  };
}
