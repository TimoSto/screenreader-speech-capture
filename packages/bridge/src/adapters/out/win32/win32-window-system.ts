import { toError } from '@screenreader-speech-capture/shared/rules';
import type { AppWindow, WindowSystem } from '../../../application/ports/out/window-system.js';
import type { Availability } from '../../../domain/availability.js';
import type { ForegroundWindow } from '../../../domain/native-input.js';
import type { Hwnd, Win32 } from './win32.js';

/**
 * {@link WindowSystem} on Win32 (docs/usage/native-input.md#bringing-the-browser-to-the-front).
 * Windows lets a background process take the foreground only in some cases, so `bringToFront`
 * first taps Alt (the bridge is then the process that sent the last input, which Windows
 * allows), and if that wasn't enough, tries once more attached to the foreground window's input
 * thread. A window that is already in front gets no input at all: it would receive the Alt tap
 * itself, and a browser then moves keyboard focus from the page to its menu. A failing native call
 * rejects the method's promise, as the port's methods do, instead of throwing.
 */
export class Win32WindowSystem implements WindowSystem {
  readonly availability: Availability = { available: true, backend: 'koffi' };

  readonly #win32: Win32;

  constructor(win32: Win32) {
    this.#win32 = win32;
  }

  foregroundWindow(): Promise<ForegroundWindow | null> {
    return this.#settle(() => this.#foregroundWindow());
  }

  #foregroundWindow(): ForegroundWindow | null {
    const win32 = this.#win32;
    const hwnd = win32.foreground();
    if (hwnd === 0) return null;
    // 0: the window is already gone.
    const { pid } = win32.owner(hwnd);
    return pid === 0 ? null : { pid, title: win32.title(hwnd) };
  }

  processTree(rootPid: number): Promise<Set<number>> {
    return this.#settle(() => this.#processTree(rootPid));
  }

  #processTree(rootPid: number): Set<number> {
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

  topLevelWindows(): Promise<AppWindow[]> {
    return this.#settle(() => this.#topLevelWindows());
  }

  #topLevelWindows(): AppWindow[] {
    const win32 = this.#win32;
    const windows: AppWindow[] = [];
    for (const hwnd of win32.topLevelWindows()) {
      if (!win32.isVisible(hwnd) || win32.ownerWindow(hwnd) !== 0) continue;
      windows.push({
        handle: hwnd,
        pid: win32.owner(hwnd).pid,
        title: win32.title(hwnd),
      });
    }
    return windows;
  }

  bringToFront(window: AppWindow): Promise<boolean> {
    return this.#settle(() => this.#bringToFront(window));
  }

  #bringToFront(window: AppWindow): boolean {
    const win32 = this.#win32;
    const hwnd = window.handle as Hwnd;
    if (win32.isMinimized(hwnd)) win32.restore(hwnd);
    if (win32.foreground() === hwnd) return true;
    win32.tapAlt();
    win32.setForeground(hwnd);
    win32.bringToTop(hwnd);
    if (win32.foreground() !== hwnd) this.#attachedToForeground(hwnd);
    return win32.foreground() === hwnd;
  }

  /** Brings `hwnd` forward while attached to the input thread of the current foreground window. */
  #attachedToForeground(hwnd: Hwnd): void {
    const win32 = this.#win32;
    const current = win32.foreground();
    const own = win32.currentThread();
    const theirs = current === 0 ? 0 : win32.owner(current).thread;
    const attached = theirs !== 0 && theirs !== own && win32.attachInput(own, theirs, true);
    try {
      win32.setForeground(hwnd);
      win32.bringToTop(hwnd);
    } finally {
      if (attached) win32.attachInput(own, theirs, false);
    }
  }

  /** `fn`'s result, or its error as a rejection: the port's methods never throw synchronously. */
  #settle<T>(fn: () => T): Promise<T> {
    try {
      return Promise.resolve(fn());
    } catch (error) {
      return Promise.reject(toError(error));
    }
  }
}
