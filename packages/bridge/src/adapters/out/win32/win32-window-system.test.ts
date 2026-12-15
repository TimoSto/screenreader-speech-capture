import { describe, expect, it } from 'vitest';
import { fakeWin32 } from '../../../../test/fake-win32.js';
import type { WindowId } from '../../../application/ports/out/window-system.js';
import type { Win32 } from './win32.js';
import { Win32ProcessTree } from './win32-process-tree.js';
import { Win32WindowSystem } from './win32-window-system.js';

const windowId = (n: number) => n as WindowId;

describe('Win32WindowSystem', () => {
  it('rejects, rather than throws, when a native call fails', async () => {
    const { win32 } = fakeWin32([{ hwnd: 1, pid: 10, thread: 5, title: 'Page - Chromium' }], []);
    const failing: Win32 = {
      ...win32,
      processes: () => {
        throw new Error('CreateToolhelp32Snapshot failed');
      },
      topLevelWindows: () => {
        throw new Error('EnumWindows failed');
      },
      foreground: () => {
        throw new Error('GetForegroundWindow failed');
      },
    };
    const windows = new Win32WindowSystem(failing);
    const page = { id: windowId(1), pid: 10, title: 'Page - Chromium' };
    const tree = new Win32ProcessTree(failing);
    let treeOf: Promise<unknown> | undefined;
    expect(() => (treeOf = tree.treeOf(10))).not.toThrow();
    await expect(treeOf).rejects.toThrow('CreateToolhelp32Snapshot failed');
    await expect(windows.topLevelWindows()).rejects.toThrow('EnumWindows failed');
    await expect(windows.foregroundWindow()).rejects.toThrow('GetForegroundWindow failed');
    await expect(windows.bringToFront(page)).rejects.toThrow('GetForegroundWindow failed');
  });

  it('collects a process tree from the parent ids', async () => {
    const { win32 } = fakeWin32(
      [],
      [
        { pid: 0, parentPid: 0 },
        { pid: 10, parentPid: 1 },
        { pid: 11, parentPid: 10 },
        { pid: 12, parentPid: 11 },
        { pid: 20, parentPid: 1 },
      ],
    );
    expect([...(await new Win32ProcessTree(win32).treeOf(10))].sort()).toEqual([10, 11, 12]);
  });

  it('lists visible windows that no other window owns, front to back', async () => {
    const { win32 } = fakeWin32(
      [
        { hwnd: 1, pid: 10, thread: 5, title: 'Page - Chromium' },
        { hwnd: 2, pid: 10, thread: 5, title: 'hidden', visible: false },
        { hwnd: 3, pid: 10, thread: 5, title: 'popup', owner: 1 },
        { hwnd: 4, pid: 20, thread: 6, title: 'Editor' },
      ],
      [],
    );
    const windows = await new Win32WindowSystem(win32).topLevelWindows();
    expect(windows.map((w) => [w.id, w.pid, w.title])).toEqual([
      [1, 10, 'Page - Chromium'],
      [4, 20, 'Editor'],
    ]);
  });

  it('tells the foreground window, and null without one', async () => {
    const { win32, setForegroundWindow } = fakeWin32(
      [{ hwnd: 1, pid: 10, thread: 5, title: 'Page - Chromium' }],
      [],
    );
    const system = new Win32WindowSystem(win32);
    await expect(system.foregroundWindow()).resolves.toBeNull();
    setForegroundWindow(1);
    await expect(system.foregroundWindow()).resolves.toEqual({
      pid: 10,
      title: 'Page - Chromium',
    });
  });

  it('answers null for a foreground window that is already gone', async () => {
    const { win32, setForegroundWindow } = fakeWin32([], []);
    setForegroundWindow(9);
    const gone = { ...win32, owner: () => ({ pid: 0, thread: 0 }) };
    await expect(new Win32WindowSystem(gone).foregroundWindow()).resolves.toBeNull();
  });

  it('restores a minimised window and taps Alt before bringing it to the front', async () => {
    const page = { hwnd: 1, pid: 10, thread: 5, title: 'Page', minimized: true };
    const { win32, calls } = fakeWin32([page], []);
    const system = new Win32WindowSystem(win32);
    const [window] = await system.topLevelWindows();
    await expect(system.bringToFront(window!)).resolves.toBe(true);
    expect(calls).toEqual(['restore 1', 'alt', 'setForeground 1', 'bringToTop 1']);
  });

  it('sends no input to a window that is already in front', async () => {
    const { win32, calls, setForegroundWindow } = fakeWin32(
      [{ hwnd: 1, pid: 10, thread: 5, title: 'Page' }],
      [],
    );
    setForegroundWindow(1);
    const system = new Win32WindowSystem(win32);
    const [window] = await system.topLevelWindows();
    await expect(system.bringToFront(window!)).resolves.toBe(true);
    expect(calls).toEqual([]);
  });

  it("tries again attached to the foreground window's input thread", async () => {
    const page = { hwnd: 1, pid: 10, thread: 5, title: 'Page' };
    const editor = { hwnd: 2, pid: 20, thread: 6, title: 'Editor' };
    const { win32, calls, rules, setForegroundWindow } = fakeWin32([page, editor], []);
    setForegroundWindow(2);
    rules.needsAttach = true;
    const system = new Win32WindowSystem(win32);
    const [window] = await system.topLevelWindows();
    await expect(system.bringToFront(window!)).resolves.toBe(true);
    expect(calls.slice(3)).toEqual([
      'attach 1->6 true',
      'setForeground 1',
      'bringToTop 1',
      'attach 1->6 false',
    ]);
  });

  it('reports false when the window still is not in front', async () => {
    const { win32, rules } = fakeWin32([{ hwnd: 1, pid: 10, thread: 5, title: 'Page' }], []);
    rules.never = true;
    const system = new Win32WindowSystem(win32);
    const [window] = await system.topLevelWindows();
    await expect(system.bringToFront(window!)).resolves.toBe(false);
  });
});
