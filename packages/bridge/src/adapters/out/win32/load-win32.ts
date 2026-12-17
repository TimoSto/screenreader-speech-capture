import type { Logger } from '../../../application/ports/out/logger.js';
import type { ExtendedKeyboard } from '../../common/input/extended-keyboard.js';
import { type Loaded, loadOptional } from '../../common/optional/load-optional.js';
import { bindWin32, type KoffiApi } from './win32-bindings.js';
import { bindExtendedKeyboard } from './win32-extended-keyboard.js';
import type { Win32 } from './win32.js';

/** Where the Win32 calls are loaded. Tests replace it. */
export interface Win32Runtime {
  readonly platform: NodeJS.Platform;
  /** Imports `koffi`, an optional dependency. */
  readonly importKoffi: () => Promise<unknown>;
}

const thisProcess: Win32Runtime = {
  platform: process.platform,
  importKoffi: () => import('koffi'),
};

/**
 * The Win32 calls that bring a window to the front, name the foreground window and read the process
 * tree, and logs whether they are available
 * (docs/usage/native-input.md#bringing-the-browser-to-the-front). Only on Windows, with `koffi`.
 */
export async function loadWin32(
  logger: Logger,
  { platform, importKoffi }: Win32Runtime = thisProcess,
): Promise<Loaded<Win32>> {
  if (platform !== 'win32') {
    logger.debug('bringing windows to the front is off: only on Windows');
    return { ok: false, reason: 'only on Windows' };
  }
  const loaded = await loadOptional('koffi', importKoffi, bindWin32);
  if (loaded.ok) logger.info('bringing windows to the front is available (koffi)');
  else logger.warn(`bringing windows to the front is off: ${loaded.reason}`);
  return loaded;
}

/**
 * The keys robotjs can't send, also through `koffi`. `undefined` without it: the rest of native
 * input works, and a request with such a key answers `INPUT_DISABLED`.
 */
export async function loadExtendedKeyboard(
  logger: Logger,
  { platform, importKoffi }: Win32Runtime = thisProcess,
): Promise<ExtendedKeyboard | undefined> {
  if (platform !== 'win32') return undefined;
  const loaded = await loadOptional('koffi', importKoffi, (koffi: KoffiApi) =>
    bindExtendedKeyboard(koffi),
  );
  if (loaded.ok) return loaded.value;
  logger.warn(`the keys numpadenter and numpaddivide are off: ${loaded.reason}`);
  return undefined;
}
