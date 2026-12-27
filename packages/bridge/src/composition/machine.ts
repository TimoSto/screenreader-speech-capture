import { DisabledProcessTree } from '../adapters/out/input/disabled-process-tree.js';
import { DisabledWindowSystem } from '../adapters/out/input/disabled-window-system.js';
import { loadWin32 } from '../adapters/out/win32/load-win32.js';
import { Win32ProcessTree } from '../adapters/out/win32/win32-process-tree.js';
import { Win32WindowSystem } from '../adapters/out/win32/win32-window-system.js';
import type { Logger } from '../application/ports/out/logger.js';
import type { ProcessTree } from '../application/ports/out/process-tree.js';
import type { WindowSystem } from '../application/ports/out/window-system.js';

/** The two out-ports that read the machine's windows and processes, built together from one binding. */
export interface Machine {
  windows: WindowSystem;
  processTree: ProcessTree;
}

/**
 * Both ports on the Win32 calls. Without those, the bridge keeps running with a window system that
 * can't tell the foreground window and answers `INPUT_DISABLED` otherwise
 * (docs/usage/native-input.md#bringing-the-browser-to-the-front).
 */
async function createMachine(logger: Logger): Promise<Machine> {
  const win32 = await loadWin32(logger);
  if (!win32.ok) {
    return {
      windows: new DisabledWindowSystem(win32.reason),
      processTree: new DisabledProcessTree(win32.reason),
    };
  }
  return {
    windows: new Win32WindowSystem(win32.value),
    processTree: new Win32ProcessTree(win32.value, logger),
  };
}

/**
 * The machine's ports: both from `replacements`, or both real. Replacing only one would leave the
 * other reading this machine (and loading `koffi`) under a test, so that is an error.
 */
export async function resolveMachine(
  replacements: { windows?: WindowSystem | undefined; processTree?: ProcessTree | undefined },
  logger: Logger,
): Promise<Machine> {
  const { windows, processTree } = replacements;
  if (windows && processTree) return { windows, processTree };
  if (windows || processTree) {
    throw new Error('replace the window system and the process tree together, or neither');
  }
  return createMachine(logger);
}
