import { DisabledInputInjector } from '../adapters/out/input/disabled-input-injector.js';
import { loadRobotjs } from '../adapters/out/robotjs/load-robotjs.js';
import { RobotjsInputInjector } from '../adapters/out/robotjs/robotjs-input-injector.js';
import { loadExtendedKeyboard } from '../adapters/out/win32/load-win32.js';
import type { InputInjector } from '../application/ports/out/input-injector.js';
import type { Logger } from '../application/ports/out/logger.js';

/**
 * Native input through robotjs. Without it, the bridge keeps running with an injector that answers
 * `INPUT_DISABLED` (docs/usage/native-input.md#when-input-is-not-available).
 */
export async function createInputInjector(logger: Logger): Promise<InputInjector> {
  const robot = await loadRobotjs(logger);
  if (!robot.ok) return new DisabledInputInjector(robot.reason);
  return new RobotjsInputInjector(robot.value, await loadExtendedKeyboard(logger));
}
