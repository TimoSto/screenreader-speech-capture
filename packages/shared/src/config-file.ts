// Reading and writing the config files of bridge and client. A Node-only entry
// (`@screenreader-speech-capture/shared/config-file`), kept out of `index.ts` like platform-paths.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/** `JSON.parse` that accepts a leading byte order mark (Notepad and PowerShell write one). */
export function parseJson(text: string): unknown {
  return JSON.parse(text.replace(/^\uFEFF/, '')) as unknown;
}

export interface ReplaceFileOptions {
  /** Runs once the new content is on disk, before it takes the file's place. */
  beforeRename?: (() => Promise<void>) | undefined;
}

/** What Windows answers a rename with while another handle holds one of the files. */
const BLOCKED = new Set(['EPERM', 'EACCES', 'EBUSY']);
/** The waits before each further try, about 0.6 s in all. */
const RENAME_DELAYS_MS = [10, 20, 40, 80, 160, 320];

/**
 * `fs.rename`, tried again while it is blocked: on Windows another writer, an antivirus scan or
 * the search indexer can hold a file for a moment.
 */
async function rename(from: string, to: string): Promise<void> {
  for (const delay of RENAME_DELAYS_MS) {
    try {
      return await fs.rename(from, to);
    } catch (error) {
      if (!BLOCKED.has((error as NodeJS.ErrnoException).code ?? '')) throw error;
      await sleep(delay);
    }
  }
  await fs.rename(from, to);
}

/**
 * Writes a temporary file, flushes it to disk and renames it over `file`, so a crash never leaves
 * half a file. Creates the folder if needed. Each write has its own temporary file, so writes at
 * the same time don't take each other's.
 */
export async function replaceFile(
  file: string,
  content: string,
  { beforeRename }: ReplaceFileOptions = {},
): Promise<void> {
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
    await beforeRename?.();
    await rename(temporary, file);
  } catch (error) {
    // The first failure is the one to report.
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}
