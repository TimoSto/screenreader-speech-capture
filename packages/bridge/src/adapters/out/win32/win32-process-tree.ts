import { toError } from '@screenreader-speech-capture/shared/rules';
import type { ProcessTree } from '../../../application/ports/out/process-tree.js';
import type { Win32 } from './win32.js';

/** {@link ProcessTree} on Win32: a snapshot of the process list. A failing call rejects. */
export class Win32ProcessTree implements ProcessTree {
  readonly #win32: Pick<Win32, 'processes'>;

  constructor(win32: Pick<Win32, 'processes'>) {
    this.#win32 = win32;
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
    const tree = new Set<number>([rootPid]);
    const open = [rootPid];
    for (let pid = open.pop(); pid !== undefined; pid = open.pop()) {
      for (const child of children.get(pid) ?? []) {
        if (tree.has(child)) continue;
        tree.add(child);
        open.push(child);
      }
    }
    return tree;
  }
}
