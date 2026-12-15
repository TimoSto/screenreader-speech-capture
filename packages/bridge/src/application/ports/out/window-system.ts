import type { Availability } from '../../../domain/availability.js';
import type { ForegroundWindow } from '../../../domain/native-input.js';

/**
 * Names a window to the window system that reported it. The application only hands it back
 * (`bringToFront`); what it stands for (a Win32 `HWND`) is the adapter's.
 */
export type WindowId = number & { readonly __brand: 'WindowId' };

/** A visible top-level window (no owner window), as the window system reports it. */
export interface AppWindow {
  readonly id: WindowId;
  /** The process that owns it. */
  readonly pid: number;
  readonly title: string;
}

/**
 * The machine's windows, for bringing a browser window the bridge started to the
 * front (docs/usage/native-input.md#bringing-the-browser-to-the-front) and for naming the window
 * input goes to (docs/usage/native-input.md#which-window-received-the-input). Only facts, no
 * rules: which window to pick is the application's. Where `availability` says it is off (not
 * Windows, `koffi` not loaded), every method but `foregroundWindow` rejects: the application checks
 * it first and refuses the request itself.
 */
export interface WindowSystem {
  /** Whether windows can be brought to the front here (`GET /status`, `input.focus`). */
  readonly availability: Availability;
  /**
   * The window in front now, `null` if there is none (a locked desktop, a switch between windows),
   * `undefined` where the machine's windows can't be read.
   */
  foregroundWindow(): Promise<ForegroundWindow | null | undefined>;
  /** The visible top-level windows without an owner window, front to back. */
  topLevelWindows(): Promise<AppWindow[]>;
  /**
   * Makes the window the foreground window; `true` if it is the foreground window afterwards.
   * Settles without waiting for I/O, so the caller's focus marker gets into the speech log ahead
   * of the speech the focus causes.
   */
  bringToFront(window: AppWindow): Promise<boolean>;
}
