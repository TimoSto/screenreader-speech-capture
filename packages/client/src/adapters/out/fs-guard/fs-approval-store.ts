import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import { parseJson, replaceFile } from '@screenreader-speech-capture/shared/config-file';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as v from 'valibot';
import type { ApprovalStore } from '../../../application/ports/out/approval-store.js';
import { GuardError } from '../../../domain/errors.js';
import { APPROVALS_FILE } from '../../common/guard-files.js';

const ApprovalsFile = v.object({
  approvals: v.array(v.object({ origin: v.string(), mode: v.literal('test-data') })),
});

type Approvals = v.InferOutput<typeof ApprovalsFile>;

/** `approvals.json` in the skills' folder: the origins a person approved for `test-data`. */
export class FsApprovalStore implements ApprovalStore {
  readonly location: string;

  /** `skills`: the skills' local folder. */
  constructor(skills: string) {
    this.location = path.join(skills, APPROVALS_FILE);
  }

  async list(): Promise<string[]> {
    return (await this.#read()).approvals.map((a) => a.origin).sort();
  }

  async add(origin: string): Promise<void> {
    const file = await this.#read();
    if (file.approvals.some((a) => a.origin === origin)) return;
    await this.#write({ approvals: [...file.approvals, { origin, mode: 'test-data' }] });
  }

  async remove(origin: string): Promise<boolean> {
    const file = await this.#read();
    const approvals = file.approvals.filter((a) => a.origin !== origin);
    if (approvals.length === file.approvals.length) return false;
    await this.#write({ approvals });
    return true;
  }

  async #read(): Promise<Approvals> {
    let text: string;
    try {
      text = await fs.readFile(this.location, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { approvals: [] };
      throw new GuardError(`Can't read ${this.location}: ${errorMessage(error)}`);
    }
    try {
      return v.parse(ApprovalsFile, parseJson(text));
    } catch (error) {
      throw new GuardError(`${this.location} is invalid: ${errorMessage(error)}`);
    }
  }

  #write(file: Approvals): Promise<void> {
    return replaceFile(this.location, `${JSON.stringify(file, null, 2)}\n`);
  }
}
