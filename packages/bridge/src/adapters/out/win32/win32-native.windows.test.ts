import { spawn } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { bindWin32, type KoffiApi } from './win32-bindings.js';
import { bindExtendedKeyboard } from './win32-extended-keyboard.js';
import { Win32WindowSystem } from './win32-window-system.js';

/** Loads the real `koffi`, as the composition root does. */
async function loadKoffi(): Promise<KoffiApi> {
  const module = (await import('koffi')) as unknown as { default?: KoffiApi } & KoffiApi;
  return module.default ?? module;
}

// The real Win32 calls through the real koffi: the unit tests only see fakes, so a wrong
// signature or a missing symbol shows up here (docs/implementation/development.md#ci--releases).
// Read-only: nothing is typed, clicked or moved on the machine.
describe.runIf(process.platform === 'win32')('Win32 through koffi (Windows only)', () => {
  it('binds every call and reads the process list, the windows and the foreground', async () => {
    const win32 = bindWin32(await loadKoffi());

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

  it('finds a grandchild in the process tree of this process', async () => {
    const windowSystem = new Win32WindowSystem(bindWin32(await loadKoffi()));
    // cmd -> node: a tree of depth two below this process.
    const child = spawn('cmd', ['/c', `"${process.execPath}" -e "setInterval(()=>{},1000)"`], {
      stdio: 'ignore',
      windowsHide: true,
    });
    try {
      await expect
        .poll(async () => (await windowSystem.processTree(process.pid)).size, { timeout: 10_000 })
        .toBeGreaterThanOrEqual(3);
      expect((await windowSystem.processTree(process.pid)).has(child.pid!)).toBe(true);
      expect(await windowSystem.topLevelWindows()).toBeInstanceOf(Array);
    } finally {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    }
  });

  it('binds keybd_event for the extended keys without sending one', async () => {
    const koffi = await loadKoffi();
    expect(() => bindExtendedKeyboard(koffi)).not.toThrow();
  });
});
