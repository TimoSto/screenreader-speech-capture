import fs from 'node:fs/promises';
import path from 'node:path';
import type { ConfigStore } from '../../../application/ports/out/config-store.js';
import type { ConfigPatch } from '../../../domain/config/index.js';
import { errorMessage } from '../../../domain/errors.js';

/**
 * The config file (docs/usage/configuration.md): JSON with the settings saved so far. Only the
 * file's own settings are written, never values from flags or environment variables.
 */
export class FsConfigStore implements ConfigStore {
  constructor(readonly location: string) {}

  async load(onWarning?: (message: string) => void): Promise<unknown> {
    const text = await this.read(this.location);
    if (text === undefined) return undefined;
    try {
      return parseJson(text);
    } catch (error) {
      const backup = await this.readBackup();
      // A hard reset can leave a blank file: the last good save is the `.bak`. Anything else is
      // somebody's edit, and starting without it would hide the mistake.
      if (isBlank(text) && backup !== undefined) {
        onWarning?.(
          `The config file ${this.location} is empty: using the previous version, ${this.location}.bak`,
        );
        return backup;
      }
      const hint =
        backup === undefined
          ? ''
          : `. Fix it, or copy the previous version, ${this.location}.bak, over it`;
      throw new Error(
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
    await fs.mkdir(path.dirname(this.location), { recursive: true });
    const temporary = `${this.location}.${process.pid}.tmp`;
    try {
      const handle = await fs.open(temporary, 'w');
      try {
        await handle.writeFile(`${JSON.stringify(file, null, 2)}\n`, 'utf8');
        await handle.sync();
      } finally {
        await handle.close();
      }
      await this.keepPrevious(onWarning);
      await fs.rename(temporary, this.location);
    } catch (error) {
      await fs.rm(temporary, { force: true });
      throw error;
    }
  }

  /**
   * Keeps the file a save is about to replace: one that parses as `config.json.bak`, for `load`
   * to fall back on, so a broken one never overwrites a good one. A broken one (edited while the
   * bridge ran) as `config.json.broken`. A blank one holds nothing to keep.
   */
  private async keepPrevious(onWarning?: (message: string) => void): Promise<void> {
    const text = await this.read(this.location);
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

  private async read(file: string): Promise<string | undefined> {
    try {
      return await fs.readFile(file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw new Error(`Cannot read the config file ${file}: ${errorMessage(error)}`, {
        cause: error,
      });
    }
  }

  private async readBackup(): Promise<unknown> {
    try {
      const text = await this.read(`${this.location}.bak`);
      return text === undefined ? undefined : parseJson(text);
    } catch {
      return undefined;
    }
  }
}

/** `JSON.parse` that accepts a leading byte order mark (Notepad and PowerShell write one). */
function parseJson(text: string): unknown {
  return JSON.parse(text.replace(/^\uFEFF/, '')) as unknown;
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
