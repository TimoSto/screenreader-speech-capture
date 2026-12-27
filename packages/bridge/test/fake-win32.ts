import type { Hwnd, Win32 } from '../src/adapters/out/win32/win32.js';

interface FakeWindow {
  hwnd: Hwnd;
  pid: number;
  thread: number;
  title: string;
  visible?: boolean;
  owner?: Hwnd;
  minimized?: boolean;
}

/** A desktop of windows (front to back) and processes; records the calls that change things. */
export function fakeWin32(windows: FakeWindow[], processes: { pid: number; parentPid: number }[]) {
  const calls: string[] = [];
  let foreground: Hwnd = 0;
  /** `setForeground` only works while attached to the foreground thread, or not at all. */
  const rules = { needsAttach: false, never: false };
  let attached = false;
  const byHwnd = (hwnd: Hwnd) => windows.find((w) => w.hwnd === hwnd)!;
  const win32: Win32 = {
    processes: () => processes,
    createdAt: () => 1n,
    topLevelWindows: () => windows.map((w) => w.hwnd),
    owner: (hwnd) => ({ pid: byHwnd(hwnd).pid, thread: byHwnd(hwnd).thread }),
    isVisible: (hwnd) => byHwnd(hwnd).visible ?? true,
    ownerWindow: (hwnd) => byHwnd(hwnd).owner ?? 0,
    title: (hwnd) => byHwnd(hwnd).title,
    isMinimized: (hwnd) => byHwnd(hwnd).minimized ?? false,
    restore: (hwnd) => void calls.push(`restore ${hwnd}`),
    tapAlt: () => void calls.push('alt'),
    setForeground: (hwnd) => {
      calls.push(`setForeground ${hwnd}`);
      if (rules.never || (rules.needsAttach && !attached)) return false;
      foreground = hwnd;
      return true;
    },
    bringToTop: (hwnd) => void calls.push(`bringToTop ${hwnd}`),
    foreground: () => foreground,
    currentThread: () => 1,
    attachInput: (thread, toThread, attach) => {
      calls.push(`attach ${thread}->${toThread} ${attach}`);
      attached = attach;
      return true;
    },
  };
  return {
    win32,
    calls,
    rules,
    setForegroundWindow: (hwnd: Hwnd) => (foreground = hwnd),
  };
}
