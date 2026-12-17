import type { Logger } from '../../../application/ports/out/logger.js';
import { type Loaded, loadOptional } from '../../common/optional/load-optional.js';
import type { RobotApi } from './robotjs-input-injector.js';

/**
 * Loads `@jitsi/robotjs`, an optional dependency, and logs whether native input is available
 * (docs/usage/native-input.md#when-input-is-not-available). `importModule` is for tests.
 */
export async function loadRobotjs(
  logger: Logger,
  importModule: () => Promise<unknown> = () => import('@jitsi/robotjs'),
): Promise<Loaded<RobotApi>> {
  const loaded = await loadOptional('@jitsi/robotjs', importModule, (robot: RobotApi) => robot);
  if (loaded.ok) logger.info('native input is available (robotjs)');
  else logger.warn(`native input is off: ${loaded.reason}`);
  return loaded;
}
