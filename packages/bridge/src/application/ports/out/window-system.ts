import type { Availability } from '../../../domain/availability.js';

/** The foreground window: the one native input goes to. */
export interface ForegroundWindow {
  /** The process that owns it. */
  readonly pid: number;
  /** Empty for a window without a title. */
  readonly title: string;
}

/** A visible top-level window (no owner window), as the window system reports it. */
export interface AppWindow {
  /** Opaque to the application: only handed back to `bringToFront`. */
  readonly handle: unknown;
  /** The process that owns it. */
  readonly pid: number;
  readonly title: string;
  readonly className: string;
}

/**
 * The machine's processes and windows, for bringing a browser window the bridge started to the
 * front (docs/usage/native-input.md#bringing-the-browser-to-the-front) and for naming the window
 * input goes to (docs/usage/native-input.md#which-window-received-the-input). Only facts, no
 * rules: which window to pick is the application's. Where it can't work (not Windows, `koffi` not
 * loaded), every method but `foregroundWindow` rejects with an `INPUT_DISABLED` `AppError`.
 */
export interface WindowSystem {
  /** Whether windows can be brought to the front here (`GET /status`, `input.focus`). */
  readonly availability: Availability;
  /**
   * The window in front now, `null` if there is none (a locked desktop, a switch between windows),
   * `undefined` where the machine's windows can't be read.
   */
  foregroundWindow(): Promise<ForegroundWindow | null | undefined>;
  /** `rootPid` and every process below it. */
  processTree(rootPid: number): Promise<Set<number>>;
  /** The visible top-level windows without an owner window, front to back. */
  topLevelWindows(): Promise<AppWindow[]>;
  /** Makes the window the foreground window; `true` if it is the foreground window afterwards. */
  bringToFront(window: AppWindow): Promise<boolean>;
}
