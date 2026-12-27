import { spawn } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { MemoryLogger } from '../../../../test/fakes.js';
import { loadExtendedKeyboard, loadWin32 } from './load-win32.js';
import type { Win32 } from './win32.js';
import { Win32ProcessTree } from './win32-process-tree.js';
import { Win32WindowSystem } from './win32-window-system.js';

/** The real bindings, loaded as the composition root does. */
async function load(): Promise<Win32> {
  const win32 = await loadWin32(new MemoryLogger());
  if (!win32.ok) throw new Error(win32.reason);
  return win32.value;
}

let bound: Promise<Win32> | undefined;

/**
 * Made once: koffi type names (`PROCESSENTRY32W`, `EnumWindowsProc`) are global
 * to the process, so a second `bindWin32` throws "Duplicate type name". The bridge binds once too.
 */
const real = (): Promise<Win32> => (bound ??= load());

// The real Win32 calls through the real koffi: the unit tests only see fakes, so a wrong
// signature or a missing symbol shows up here (docs/implementation/development.md#ci--releases).
// Read-only: nothing is typed, clicked or moved on the machine.
describe.runIf(process.platform === 'win32')('Win32 through koffi (Windows only)', () => {
  it('binds every call and reads the process list, the windows and the foreground', async () => {
    const win32 = await real();

    const own = win32.processes().find(({ pid }) => pid === process.pid);
    expect(own?.parentPid).toBe(process.ppid);
    expect(win32.currentThread()).toBeGreaterThan(0);
    for (const hwnd of win32.topLevelWindows()) {
      expect(win32.owner(hwnd).pid).toBeTypeOf('number');
      expect(win32.title(hwnd)).toBeTypeOf('string');
      expect(win32.isVisible(hwnd)).toBeTypeOf('boolean');
      expect(win32.isMinimized(hwnd)).toBeTypeOf('boolean');
      expect(win32.ownerWindow(hwnd)).toBeTypeOf('number');
    }
    expect(win32.foreground()).toBeTypeOf('number');
  });

  it('reads when a process was created, and nothing for one it cannot open', async () => {
    const win32 = await real();

    const created = win32.createdAt(process.pid);
    // 100 ns steps since 1601. The clock may have been adjusted a little since the start.
    const createdMs = Number(created! / 10_000n) - 11_644_473_600_000;
    expect(Math.abs(createdMs - (Date.now() - process.uptime() * 1000))).toBeLessThan(60_000);
    // The System Idle Process can't be opened.
    expect(win32.createdAt(0)).toBeUndefined();
  });

  it('finds a grandchild in the process tree of this process', async () => {
    const win32 = await real();
    const windowSystem = new Win32WindowSystem(win32);
    const processTree = new Win32ProcessTree(win32, new MemoryLogger());
    // node -> node: a tree of depth two below this process, without a shell (cmd's quoting).
    const idle = 'setInterval(() => {}, 1000)';
    const spawnIdle = `require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(idle)}], { stdio: 'ignore' })`;
    const child = spawn(process.execPath, ['-e', `${spawnIdle}; ${idle}`], {
      stdio: 'ignore',
      windowsHide: true,
    });
    try {
      await expect
        .poll(async () => (await processTree.treeOf(process.pid)).size, { timeout: 10_000 })
        .toBeGreaterThanOrEqual(3);
      expect((await processTree.treeOf(process.pid)).has(child.pid!)).toBe(true);
      expect(win32.createdAt(child.pid!)! >= win32.createdAt(process.pid)!).toBe(true);
      expect(await windowSystem.topLevelWindows()).toBeInstanceOf(Array);
    } finally {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    }
  });

  it('binds keybd_event for the extended keys without sending one', async () => {
    const logger = new MemoryLogger();
    expect(await loadExtendedKeyboard(logger)).toBeDefined();
    expect(logger.lines).toEqual([]);
  });
});
