import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import { parseJson, replaceFile } from '@screenreader-speech-capture/shared/config-file';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as v from 'valibot';
import type { RunStore } from '../../../application/ports/out/run-store.js';
import { GuardError } from '../../../domain/errors.js';
import { RUN_MODES, runBaseUrl, type DeclaredRun } from '../../../domain/run-guard.js';

const RunFile = v.object({
  baseUrl: v.pipe(
    v.string(),
    v.check((url) => runBaseUrl(url) === url, 'must be an http(s) URL without query'),
  ),
  mode: v.picklist(RUN_MODES),
  dossier: v.optional(
    v.object({
      folder: v.string(),
      app: v.string(),
      environment: v.string(),
      workflow: v.optional(v.string()),
    }),
  ),
  pageUrl: v.optional(
    v.pipe(
      v.string(),
      v.check((url) => runBaseUrl(url) !== undefined, 'must be an http(s) URL'),
    ),
  ),
});

/** One JSON file per Claude Code session: `runs/active/<session>.json` in the skills' folder. */
export class FsRunStore implements RunStore {
  readonly #folder: string;

  /** `skills`: the skills' local folder. */
  constructor(skills: string) {
    this.#folder = path.join(skills, 'runs', 'active');
  }

  async load(session: string): Promise<DeclaredRun | undefined> {
    const file = this.#file(session);
    let text: string;
    try {
      text = await fs.readFile(file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw new GuardError(`Can't read the run file ${file}: ${errorMessage(error)}`);
    }
    try {
      return v.parse(RunFile, parseJson(text));
    } catch (error) {
      throw new GuardError(`The run file ${file} is invalid: ${errorMessage(error)}`);
    }
  }

  async save(session: string, run: DeclaredRun): Promise<void> {
    await replaceFile(this.#file(session), `${JSON.stringify(run, null, 2)}\n`);
  }

  async remove(session: string): Promise<boolean> {
    try {
      await fs.rm(this.#file(session));
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
      throw error;
    }
  }

  #file(session: string): string {
    // The store stays inside its folder whatever its callers checked.
    if (!/^[\w-]+$/.test(session)) throw new GuardError(`"${session}" can't name a run file.`);
    return path.join(this.#folder, `${session}.json`);
  }
}
