import os from 'node:os';
import { appDir } from '@screenreader-speech-capture/shared/platform-paths';

/**
 * The skills' local folder (packages/client/skills/references/local-data.md):
 * `screenreader-speech-capture/skills/` in the user's state folder.
 */
export function skillsDir(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home: string = os.homedir(),
): string {
  return appDir('state', ['skills'], { platform, env, home });
}
