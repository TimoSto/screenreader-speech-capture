// Reading and writing the config files of bridge and client. A Node-only entry
// (`@screenreader-speech-capture/shared/config-file`), kept out of `index.ts` like platform-paths.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

/** `JSON.parse` that accepts a leading byte order mark (Notepad and PowerShell write one). */
export function parseJson(text: string): unknown {
  return JSON.parse(text.replace(/^\uFEFF/, '')) as unknown;
}

export interface ReplaceFileOptions {
  /** Runs once the new content is on disk, before it takes the file's place. */
  beforeRename?: (() => Promise<void>) | undefined;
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
    await fs.rename(temporary, file);
  } catch (error) {
    // The first failure is the one to report.
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}
