import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import { DisabledInputInjector } from '../adapters/out/input/disabled-input-injector.js';
import type { ExtendedKeyboard } from '../adapters/common/input/extended-keyboard.js';
import {
  type RobotApi,
  RobotjsInputInjector,
} from '../adapters/out/robotjs/robotjs-input-injector.js';
import { bindExtendedKeyboard } from '../adapters/out/win32/win32-extended-keyboard.js';
import type { InputInjector } from '../application/ports/out/input-injector.js';
import type { Logger } from '../application/ports/out/logger.js';
import { loadKoffi } from './koffi.js';

/**
 * Loads `@jitsi/robotjs`, an optional dependency. When it can't be loaded (no prebuilt binary for
 * this platform, not installed), the bridge keeps running with an injector that answers
 * `INPUT_DISABLED` (docs/usage/native-input.md#when-input-is-not-available).
 */
export async function createInputInjector(logger: Logger): Promise<InputInjector> {
  try {
    const module = (await import('@jitsi/robotjs')) as unknown as {
      default?: RobotApi;
    } & RobotApi;
    const robot = module.default ?? module;
    logger.info('native input is available (robotjs)');
    return new RobotjsInputInjector(robot, await createExtendedKeyboard(logger));
  } catch (error) {
    const reason = `@jitsi/robotjs could not be loaded (${errorMessage(error)})`;
    logger.warn(`native input is off: ${reason}`);
    return new DisabledInputInjector(reason);
  }
}

/**
 * The keys robotjs can't send, through `koffi`, also an optional dependency. Without it the rest
 * of native input works, and a request with such a key answers `INPUT_DISABLED`.
 */
async function createExtendedKeyboard(logger: Logger): Promise<ExtendedKeyboard | undefined> {
  if (process.platform !== 'win32') return undefined;
  try {
    return bindExtendedKeyboard(await loadKoffi());
  } catch (error) {
    const reason = `koffi could not be loaded (${errorMessage(error)})`;
    logger.warn(`the keys numpadenter and numpaddivide are off: ${reason}`);
    return undefined;
  }
}
