import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { DossierStore } from '../../../application/ports/out/dossier-store.js';
import {
  dossierRole,
  type DossierDocument,
  type DossierEntry,
  type DossierProblem,
  type DossierRepo,
} from '../../../domain/dossier.js';
import { DossierReadError } from '../../../domain/errors.js';
import { readDocument } from './front-matter.js';

const FOLDERS = ['apps', 'shared'];

const typeOf = (e: { isSymbolicLink(): boolean; isDirectory(): boolean }): DossierEntry['type'] =>
  e.isSymbolicLink() ? 'symlink' : e.isDirectory() ? 'directory' : 'file';

/** Reads a dossier repo from a folder. Links aren't followed, so nothing outside it is read. */
export class FsDossierStore implements DossierStore {
  async load(path: string): Promise<DossierRepo> {
    const root = resolve(path);
    try {
      const entries: DossierEntry[] = [];
      for (const entry of await readdir(root, { withFileTypes: true })) {
        if (!FOLDERS.includes(entry.name)) continue;
        entries.push({ path: entry.name, type: typeOf(entry) });
        if (entry.isDirectory()) await walk(root, entry.name, entries);
      }
      const documents: DossierDocument[] = [];
      const problems: DossierProblem[] = [];
      for (const entry of entries) {
        const { role } = dossierRole(entry);
        if (role === 'folder' || role === 'ignored' || role === 'unexpected') continue;
        const content = await readFile(join(root, entry.path), 'utf8');
        const read = readDocument(role, entry.path, content);
        if ('document' in read) documents.push(read.document);
        else problems.push(...read.problems.map((message) => ({ file: entry.path, message })));
      }
      return { root, entries, documents, problems };
    } catch (error) {
      throw new DossierReadError(`Can't read the dossier repo ${root}: ${errorMessage(error)}`, {
        cause: error,
      });
    }
  }
}

/** Adds everything below `folder` to `entries`, without hidden files and folders. */
async function walk(root: string, folder: string, entries: DossierEntry[]): Promise<void> {
  const found = await readdir(join(root, folder), { withFileTypes: true });
  found.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  for (const entry of found) {
    if (entry.name.startsWith('.')) continue;
    const path = `${folder}/${entry.name}`;
    entries.push({ path, type: typeOf(entry) });
    if (entry.isDirectory()) await walk(root, path, entries);
  }
}
