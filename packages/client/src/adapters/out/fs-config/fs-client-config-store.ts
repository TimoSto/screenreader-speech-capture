import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  parseClientConfig,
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

  async load(): Promise<ClientConfig> {
    return parseClientConfig(await this.readRaw(), this.location);
  }

  /** Values already in the file aren't checked, so `config set` can repair an invalid one. */
  async save(patch: ClientConfigPatch): Promise<void> {
    const raw = await this.readRaw();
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
        `Cannot write the client config file ${this.location}: ${(error as Error).message}`,
        { cause: error },
      );
    }
  }

  /** The parsed file, `{}` if it doesn't exist. */
  private async readRaw(): Promise<unknown> {
    let text: string;
    try {
      text = await fs.readFile(this.location, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
      throw new ClientConfigError(
        `Cannot read the client config file ${this.location}: ${(error as Error).message}`,
        { cause: error },
      );
    }
    try {
      // A leading byte order mark (Notepad and PowerShell write one) isn't valid JSON.
      return JSON.parse(text.replace(/^\uFEFF/, '')) as unknown;
    } catch (error) {
      throw new ClientConfigError(
        `The client config file ${this.location} is not valid JSON: ${(error as Error).message}`,
        { cause: error },
      );
    }
  }
}

/**
 * Writes a temporary file, flushes it to disk and renames it, so a crash never leaves half a file.
 * Each write has its own temporary file, so writes at the same time don't take each other's.
 */
async function replaceFile(file: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    const handle = await fs.open(temporary, 'w');
    try {
      await handle.writeFile(content, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await fs.rename(temporary, file);
  } catch (error) {
    // The first failure is the one to report.
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}
