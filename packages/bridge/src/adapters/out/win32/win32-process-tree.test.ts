import { describe, expect, it } from 'vitest';
import { MemoryLogger } from '../../../../test/fakes.js';
import { Win32ProcessTree } from './win32-process-tree.js';

/** A process; `createdAt: undefined` is one whose creation time can't be read. */
type Row = [pid: number, parentPid: number, createdAt: bigint | undefined];

function setup(rows: Row[]) {
  const logger = new MemoryLogger();
  const asked: number[] = [];
  const tree = new Win32ProcessTree(
    {
      processes: () => rows.map(([pid, parentPid]) => ({ pid, parentPid })),
      createdAt: (pid) => {
        asked.push(pid);
        return rows.find(([known]) => known === pid)?.[2];
      },
    },
    logger,
  );
  const treeOf = async (pid: number) => [...(await tree.treeOf(pid))].sort((a, b) => a - b);
  return { treeOf, asked, logger };
}

describe('Win32ProcessTree', () => {
  it('collects the processes below the root and asks for no other creation time', async () => {
    const { treeOf, asked, logger } = setup([
      [0, 0, undefined],
      [10, 1, 100n],
      [11, 10, 200n],
      [12, 11, 300n],
      [20, 1, 100n],
      [21, 20, 200n],
    ]);
    await expect(treeOf(10)).resolves.toEqual([10, 11, 12]);
    expect(asked.sort((a, b) => a - b)).toEqual([10, 11, 12]);
    expect(logger.lines).toEqual([]);
  });

  it("leaves out what the root's id was the parent of before it was reused", async () => {
    const { treeOf, logger } = setup([
      [10, 1, 500n],
      [11, 10, 600n],
      // Explorer: its parent had id 10 and has exited. What it starts is newer than the root.
      [30, 10, 50n],
      [31, 30, 700n],
    ]);
    await expect(treeOf(10)).resolves.toEqual([10, 11]);
    expect(logger.lines).toEqual([
      'debug process tree of 10: left out 30 (older than its parent 10)',
    ]);
  });

  it('leaves out the same below a process deeper in the tree', async () => {
    // 30 is newer than the root, but older than the process that has its parent's id now.
    const { treeOf } = setup([
      [10, 1, 100n],
      [11, 10, 500n],
      [12, 11, 600n],
      [30, 11, 300n],
      [31, 30, 700n],
    ]);
    await expect(treeOf(10)).resolves.toEqual([10, 11, 12]);
  });

  it('compares the times exactly, and accepts a child as old as its parent', async () => {
    const now = 134_000_000_000_000_001n; // above 2^53, as real times are
    const { treeOf } = setup([
      [10, 1, now],
      [11, 10, now],
      [12, 10, now - 1n],
    ]);
    await expect(treeOf(10)).resolves.toEqual([10, 11]);
  });

  it('leaves out a process whose time it cannot read, and what is below it', async () => {
    const { treeOf, logger } = setup([
      [10, 1, 100n],
      [11, 10, undefined],
      [12, 11, 300n],
      [13, 10, 200n],
    ]);
    await expect(treeOf(10)).resolves.toEqual([10, 13]);
    expect(logger.lines).toEqual([
      'debug process tree of 10: left out 11 (creation time not readable)',
    ]);
  });

  it("rejects when the root's time cannot be read", async () => {
    const { treeOf } = setup([
      [10, 1, undefined],
      [11, 10, 200n],
    ]);
    await expect(treeOf(10)).rejects.toThrow('the creation time of process 10 could not be read');
  });

  it('rejects, rather than throws, when a native call fails', async () => {
    const tree = new Win32ProcessTree(
      {
        processes: () => {
          throw new Error('CreateToolhelp32Snapshot failed');
        },
        createdAt: () => 1n,
      },
      new MemoryLogger(),
    );
    let treeOf: Promise<unknown> | undefined;
    expect(() => (treeOf = tree.treeOf(10))).not.toThrow();
    await expect(treeOf).rejects.toThrow('CreateToolhelp32Snapshot failed');
  });
});
