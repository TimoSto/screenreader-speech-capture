import { describe, expect, it } from 'vitest';
import { RobotjsInputInjector, type RobotApi } from './robotjs-input-injector.js';

// The real `@jitsi/robotjs` module: its native binary loads and has the calls the injector uses.
// Read-only: nothing is typed, clicked or moved on the machine.
describe.runIf(process.platform === 'win32')('robotjs (Windows only)', () => {
  it('loads and offers the calls the injector uses', async () => {
    const module = (await import('@jitsi/robotjs')) as unknown as {
      default?: RobotApi & Record<string, unknown>;
    } & RobotApi &
      Record<string, unknown>;
    const robot = module.default ?? module;

    for (const call of ['moveMouse', 'mouseClick', 'keyToggle', 'keyTap']) {
      expect(robot[call], call).toBeTypeOf('function');
    }
    expect(robot['getMousePos']).toBeTypeOf('function');
    expect(new RobotjsInputInjector(robot).availability).toEqual({
      available: true,
      backend: 'robotjs',
    });
  });
});
