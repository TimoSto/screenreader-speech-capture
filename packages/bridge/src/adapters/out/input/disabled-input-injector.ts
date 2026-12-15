import type { InputInjector } from '../../../application/ports/out/input-injector.js';
import type { Availability } from '../../../domain/availability.js';
import type { MouseButton } from '../../../domain/native-input.js';

/**
 * The injector when native input can't be loaded (docs/usage/native-input.md#when-input-is-not-available):
 * `availability` says why, and the application refuses every request (`INPUT_DISABLED`) without
 * calling it. The rest of the bridge keeps working.
 */
export class DisabledInputInjector implements InputInjector {
  readonly availability: Availability;

  readonly #reason: string;

  constructor(reason: string) {
    this.#reason = reason;
    this.availability = { available: false, reason };
  }

  /** No key is singled out: every call fails, with the reason input is off. */
  unsupportedReason(): undefined {
    return undefined;
  }

  click(_x: number, _y: number, _button: MouseButton): Promise<void> {
    return this.#fail();
  }

  keyDown(): Promise<void> {
    return this.#fail();
  }

  keyUp(): Promise<void> {
    return this.#fail();
  }

  keyTap(): Promise<void> {
    return this.#fail();
  }

  #fail(): Promise<never> {
    return Promise.reject(new Error(`Native input is not available: ${this.#reason}`));
  }
}
