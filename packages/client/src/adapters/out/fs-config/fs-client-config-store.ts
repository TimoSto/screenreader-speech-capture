import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import fs from 'node:fs/promises';
import { parseJson, replaceFile } from '@screenreader-speech-capture/shared/config-file';
import {
  parseClientConfig,
  unknownClientConfigKeys,
  type ClientConfig,
  type ClientConfigPatch,
} from '../../../domain/client-config.js';
import { ClientConfigError } from '../../../domain/errors.js';
import type { ClientConfigStore } from '../../../application/ports/out/client-config-store.js';

/**
 * The client config file (docs/usage/client.md#bridge-url): JSON, one per user. Keys this version
 * doesn't know are kept when saving.
 */
export class FsClientConfigStore implements ClientConfigStore {
  constructor(readonly location: string) {}

  async load(onWarning?: (message: string) => void): Promise<ClientConfig> {
    const raw = await this.#readRaw();
    const config = parseClientConfig(raw, this.location);
    for (const key of unknownClientConfigKeys(raw)) {
      onWarning?.(`Unknown setting ${JSON.stringify(key)} in ${this.location}, ignored`);
    }
    return config;
  }

  /** Values already in the file aren't checked, so `config set` can repair an invalid one. */
  async save(patch: ClientConfigPatch): Promise<void> {
    const raw = await this.#readRaw();
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new ClientConfigError(
        `The client config file ${this.location} must contain a JSON object`,
      );
    }
    const next = { ...(raw as Record<string, unknown>) };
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

  /** The parsed file, `{}` if it doesn't exist. */
  async #readRaw(): Promise<unknown> {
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
    try {
      return parseJson(text);
    } catch (error) {
      throw new ClientConfigError(
        `The client config file ${this.location} is not valid JSON: ${errorMessage(error)}`,
        { cause: error },
      );
    }
  }
}
