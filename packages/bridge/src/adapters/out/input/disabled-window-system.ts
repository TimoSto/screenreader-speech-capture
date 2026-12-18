import type { AppWindow, WindowSystem } from '../../../application/ports/out/window-system.js';
import type { Availability } from '../../../domain/availability.js';

/**
 * The window system where windows can't be managed (not Windows, or `koffi` could not be loaded or used):
 * there is no foreground window to tell. `availability` says why, and the application refuses every
 * focus (`INPUT_DISABLED`) without calling it. The rest of the bridge keeps working.
 */
export class DisabledWindowSystem implements WindowSystem {
  readonly availability: Availability;

  readonly #reason: string;

  constructor(reason: string) {
    this.#reason = reason;
    this.availability = { available: false, reason };
  }

  foregroundWindow(): Promise<undefined> {
    return Promise.resolve(undefined);
  }

  topLevelWindows(): Promise<AppWindow[]> {
    return this.#fail();
  }

  bringToFront(_window: AppWindow): Promise<boolean> {
    return this.#fail();
  }

  #fail(): Promise<never> {
    return Promise.reject(new Error(`Windows can't be brought to the front: ${this.#reason}`));
  }
}
