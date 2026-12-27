import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import fs from 'node:fs/promises';
import { parseJson, replaceFile } from '@screenreader-speech-capture/shared/config-file';
import {
  parseStoredSettings,
  unknownClientConfigKeys,
  type StoredSettings,
} from '../../../domain/client-config.js';
import { ClientConfigError } from '../../../domain/errors.js';
import type {
  ClientConfigPatch,
  ClientConfigStore,
} from '../../../application/ports/out/client-config-store.js';

/**
 * The client config file (docs/usage/client.md#bridge-url): JSON, one per user. Keys this version
 * doesn't know are kept when saving.
 */
export class FsClientConfigStore implements ClientConfigStore {
  constructor(readonly location: string) {}

  async load(onWarning?: (message: string) => void): Promise<StoredSettings> {
    const settings = await this.#read();
    for (const key of unknownClientConfigKeys(settings)) {
      onWarning?.(`Unknown setting ${JSON.stringify(key)} in ${this.location}, ignored`);
    }
    return settings;
  }

  /** Values already in the file aren't checked, so `config set` can repair an invalid one. */
  async save(patch: ClientConfigPatch): Promise<void> {
    const next: Record<string, unknown> = { ...(await this.#read()) };
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete next[key];
      else next[key] = value;
    }
    try {
      await replaceFile(this.location, `${JSON.stringify(next, null, 2)}\n`);
    } catch (error) {
      throw new ClientConfigError(
        `Cannot write the client config file ${this.location}: ${errorMessage(error)}`,
        { cause: error },
      );
    }
  }

  /** The file's settings, `{}` if it doesn't exist. */
  async #read(): Promise<StoredSettings> {
    let text: string;
    try {
      text = await fs.readFile(this.location, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
      throw new ClientConfigError(
        `Cannot read the client config file ${this.location}: ${errorMessage(error)}`,
        { cause: error },
      );
    }
    let raw: unknown;
    try {
      raw = parseJson(text);
    } catch (error) {
      throw new ClientConfigError(
        `The client config file ${this.location} is not valid JSON: ${errorMessage(error)}`,
        { cause: error },
      );
    }
    return parseStoredSettings(raw, this.location);
  }
}
