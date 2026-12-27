import { toError } from '@screenreader-speech-capture/shared/rules';
import type { Logger } from '../../../application/ports/out/logger.js';
import type { ProcessTree } from '../../../application/ports/out/process-tree.js';
import type { Win32 } from './win32.js';

type ProcessCalls = Pick<Win32, 'processes' | 'createdAt'>;

/**
 * {@link ProcessTree} on Win32: a snapshot of the process list. A failing call rejects.
 *
 * Windows keeps the parent id of a process whose parent has exited, and gives ids out again. So a
 * process counts as a child only if it was created no earlier than its parent
 * (docs/implementation/decisions.md#keys-can-require-a-browser-not-a-window).
 */
export class Win32ProcessTree implements ProcessTree {
  readonly #win32: ProcessCalls;
  readonly #logger: Pick<Logger, 'debug'>;

  constructor(win32: ProcessCalls, logger: Pick<Logger, 'debug'>) {
    this.#win32 = win32;
    this.#logger = logger;
  }

  treeOf(rootPid: number): Promise<Set<number>> {
    try {
      return Promise.resolve(this.#treeOf(rootPid));
    } catch (error) {
      return Promise.reject(toError(error));
    }
  }

  #treeOf(rootPid: number): Set<number> {
    const children = new Map<number, number[]>();
    for (const { pid, parentPid } of this.#win32.processes()) {
      // The System Idle Process is its own parent.
      if (pid === parentPid) continue;
      const siblings = children.get(parentPid) ?? [];
      siblings.push(pid);
      children.set(parentPid, siblings);
    }
    const rootCreatedAt = this.#win32.createdAt(rootPid);
    if (rootCreatedAt === undefined) {
      throw new Error(`the creation time of process ${rootPid} could not be read`);
    }
    const tree = new Set<number>([rootPid]);
    const open = [{ pid: rootPid, createdAt: rootCreatedAt }];
    const skipped: string[] = [];
    for (let parent = open.pop(); parent !== undefined; parent = open.pop()) {
      for (const pid of children.get(parent.pid) ?? []) {
        if (tree.has(pid)) continue;
        // Asked anew for every tree: a time remembered by process id would outlive the process.
        const createdAt = this.#win32.createdAt(pid);
        if (createdAt === undefined) {
          skipped.push(`${pid} (creation time not readable)`);
        } else if (createdAt < parent.createdAt) {
          skipped.push(`${pid} (older than its parent ${parent.pid})`);
        } else {
          tree.add(pid);
          open.push({ pid, createdAt });
        }
      }
    }
    if (skipped.length > 0) {
      this.#logger.debug(`process tree of ${rootPid}: left out ${skipped.join(', ')}`);
    }
    return tree;
  }
}
