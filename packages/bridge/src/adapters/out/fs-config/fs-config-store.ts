import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import fs from 'node:fs/promises';
import { parseJson, replaceFile } from '@screenreader-speech-capture/shared/config-file';
import { ConfigStoreError, type ConfigStore } from '../../../application/ports/out/config-store.js';
import type { ConfigPatch } from '../../../domain/config/index.js';

/**
 * The config file (docs/usage/configuration.md): JSON with the settings saved so far. Only the
 * file's own settings are written, never values from flags or environment variables.
 */
export class FsConfigStore implements ConfigStore {
  constructor(readonly location: string) {}

  async load(onWarning?: (message: string) => void): Promise<unknown> {
    const text = await this.#read(this.location);
    if (text === undefined) return undefined;
    try {
      return parseJson(text);
    } catch (error) {
      const backup = await this.#readBackup();
      // A hard reset can leave a blank file: then use the last good save, `.bak`. Any other broken
      // content was edited by someone, and starting without it would hide the mistake. Without a
      // `.bak` (the crash hit the first save), a blank file counts as a missing one.
      if (isBlank(text)) {
        const instead =
          backup === undefined
            ? 'there is no previous version, so it counts as missing'
            : `using the previous version, ${this.location}.bak`;
        onWarning?.(`The config file ${this.location} is empty: ${instead}`);
        return backup;
      }
      const hint =
        backup === undefined
          ? ''
          : `. Fix it, or copy the previous version, ${this.location}.bak, over it`;
      throw new ConfigStoreError(
        `The config file ${this.location} is not valid JSON: ${errorMessage(error)}${hint}`,
        { cause: error },
      );
    }
  }

  /**
   * Writes a temporary file, flushes it to disk and renames it, so a crash never leaves half a
   * file. The previous file is kept (`keepPrevious`).
   */
  async save(file: ConfigPatch, onWarning?: (message: string) => void): Promise<void> {
    try {
      await replaceFile(this.location, `${JSON.stringify(file, null, 2)}\n`, {
        beforeRename: () => this.#keepPrevious(onWarning),
      });
    } catch (error) {
      if (error instanceof ConfigStoreError) throw error;
      throw new ConfigStoreError(
        `Cannot write the config file ${this.location}: ${errorMessage(error)}`,
        { cause: error },
      );
    }
  }

  /**
   * Copies the file a save is about to replace. A valid one goes to `config.json.bak`, which `load`
   * falls back on; only valid files go there, so a broken one never overwrites a good backup. A
   * broken one (edited while the bridge ran) goes to `config.json.broken`. A blank one is not
   * copied.
   */
  async #keepPrevious(onWarning?: (message: string) => void): Promise<void> {
    const text = await this.#read(this.location);
    if (text === undefined || isBlank(text)) return;
    if (isJson(text)) {
      await fs.copyFile(this.location, `${this.location}.bak`);
      return;
    }
    const kept = `${this.location}.broken`;
    await fs.copyFile(this.location, kept);
    onWarning?.(
      `The config file ${this.location} was not valid JSON: kept as ${kept} before saving over it`,
    );
  }

  async #read(file: string): Promise<string | undefined> {
    try {
      return await fs.readFile(file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw new ConfigStoreError(`Cannot read the config file ${file}: ${errorMessage(error)}`, {
        cause: error,
      });
    }
  }

  async #readBackup(): Promise<unknown> {
    try {
      const text = await this.#read(`${this.location}.bak`);
      return text === undefined ? undefined : parseJson(text);
    } catch {
      return undefined;
    }
  }
}

function isJson(text: string): boolean {
  try {
    parseJson(text);
    return true;
  } catch {
    return false;
  }
}

/** Empty, or only white space and NUL bytes: what a crash can leave of a file. */
function isBlank(text: string): boolean {
  return [...text].every((char) => char === '\0' || char.trim() === '');
}
