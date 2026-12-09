import { toError } from '@screenreader-speech-capture/shared/rules';
import type { InputInjector } from '../../../application/ports/out/input-injector.js';
import type { Availability } from '../../../domain/availability.js';
import { AppError } from '../../../domain/errors.js';
import type { KeyName } from '../../../domain/key-chord.js';
import type { MouseButton } from '../../../domain/native-input.js';
import { type ExtendedKeyboard, isExtendedKey } from '../../common/input/extended-keyboard.js';

/** The part of `@jitsi/robotjs` the injector uses. */
export interface RobotApi {
  moveMouse(x: number, y: number): void;
  mouseClick(button?: string, double?: boolean): void;
  keyToggle(key: string, down: string): void;
  keyTap(key: string): void;
}

/** Domain key names that robotjs spells differently. */
const ROBOT_KEYS: Readonly<Record<string, string>> = {
  win: 'command',
  ...Object.fromEntries(
    Array.from({ length: 10 }, (_, digit) => [`numpad${digit}`, `numpad_${digit}`]),
  ),
  numpadplus: 'numpad_+',
  numpadminus: 'numpad_-',
  numpadmultiply: 'numpad_*',
  numpaddecimal: 'numpad_.',
};

const robotKey = (key: KeyName) => ROBOT_KEYS[key] ?? key;

const noExtendedKeyboard = (key: KeyName) =>
  `The key ${key} is not available: it needs koffi on Windows (see the [native-input] log)`;

/**
 * Driven adapter on `@jitsi/robotjs`: native mouse and keyboard input on Windows
 * (docs/implementation/architecture.md#native-input-in-the-bridge). Only tested on Windows, the
 * unit tests use a fake `RobotApi`. The keys robotjs can't send go to the `ExtendedKeyboard`.
 */
export class RobotjsInputInjector implements InputInjector {
  readonly availability: Availability = { available: true, backend: 'robotjs' };

  readonly #robot: RobotApi;
  readonly #extended: ExtendedKeyboard | undefined;

  constructor(robot: RobotApi, extended?: ExtendedKeyboard) {
    this.#robot = robot;
    this.#extended = extended;
  }

  unsupportedReason(key: KeyName): string | undefined {
    return isExtendedKey(key) && !this.#extended ? noExtendedKeyboard(key) : undefined;
  }

  click(x: number, y: number, button: MouseButton): Promise<void> {
    return this.#run(() => {
      this.#robot.moveMouse(x, y);
      this.#robot.mouseClick(button);
    });
  }

  keyDown(key: KeyName): Promise<void> {
    return this.#run(() => {
      if (isExtendedKey(key)) this.#keyboardFor(key).keyDown(key);
      else this.#robot.keyToggle(robotKey(key), 'down');
    });
  }

  keyUp(key: KeyName): Promise<void> {
    return this.#run(() => {
      if (isExtendedKey(key)) this.#keyboardFor(key).keyUp(key);
      else this.#robot.keyToggle(robotKey(key), 'up');
    });
  }

  keyTap(key: KeyName): Promise<void> {
    return this.#run(() => {
      if (!isExtendedKey(key)) return this.#robot.keyTap(robotKey(key));
      const keyboard = this.#keyboardFor(key);
      keyboard.keyDown(key);
      keyboard.keyUp(key);
    });
  }

  #keyboardFor(key: KeyName): ExtendedKeyboard {
    if (!this.#extended) throw new AppError('input-disabled', noExtendedKeyboard(key));
    return this.#extended;
  }

  #run(action: () => void): Promise<void> {
    try {
      action();
      return Promise.resolve();
    } catch (error) {
      return Promise.reject(toError(error));
    }
  }
}
