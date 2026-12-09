import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import { DisabledProcessTree } from '../adapters/out/input/disabled-process-tree.js';
import { DisabledWindowSystem } from '../adapters/out/input/disabled-window-system.js';
import { bindWin32 } from '../adapters/out/win32/win32-bindings.js';
import { Win32ProcessTree } from '../adapters/out/win32/win32-process-tree.js';
import { Win32WindowSystem } from '../adapters/out/win32/win32-window-system.js';
import type { Logger } from '../application/ports/out/logger.js';
import type { ProcessTree } from '../application/ports/out/process-tree.js';
import type { WindowSystem } from '../application/ports/out/window-system.js';
import { loadKoffi } from './koffi.js';

export interface Machine {
  windows: WindowSystem;
  processTree: ProcessTree;
}

/**
 * Loads `koffi`, an optional dependency, and binds the Win32 calls that bring a window to the
 * front, name the foreground window and read the process tree. Not on Windows, or when it can't be
 * loaded, the bridge keeps running with a window system that can't tell the foreground window and
 * answers `INPUT_DISABLED` otherwise (docs/usage/native-input.md#bringing-the-browser-to-the-front).
 */
export async function createWindowSystem(logger: Logger): Promise<Machine> {
  if (process.platform !== 'win32') {
    logger.debug('bringing windows to the front is off: only on Windows');
    return disabled('only on Windows');
  }
  try {
    const win32 = bindWin32(await loadKoffi());
    logger.info('bringing windows to the front is available (koffi)');
    return { windows: new Win32WindowSystem(win32), processTree: new Win32ProcessTree(win32) };
  } catch (error) {
    const reason = `koffi could not be loaded (${errorMessage(error)})`;
    logger.warn(`bringing windows to the front is off: ${reason}`);
    return disabled(reason);
  }
}

function disabled(reason: string): Machine {
  return {
    windows: new DisabledWindowSystem(reason),
    processTree: new DisabledProcessTree(reason),
  };
}
