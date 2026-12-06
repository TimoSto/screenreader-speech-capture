import { describe, expect, it } from 'vitest';
import { RobotjsInputInjector } from './robotjs-input-injector.js';

function setup({ extended = true } = {}) {
  const calls: string[] = [];
  const injector = new RobotjsInputInjector(
    {
      moveMouse: (x, y) => void calls.push(`move ${x},${y}`),
      mouseClick: (button) => void calls.push(`mouse ${button}`),
      keyToggle: (key, down) => void calls.push(`toggle ${key} ${down}`),
      keyTap: (key) => void calls.push(`tap ${key}`),
    },
    extended
      ? {
          keyDown: (key) => void calls.push(`extended ${key} down`),
          keyUp: (key) => void calls.push(`extended ${key} up`),
        }
      : undefined,
  );
  return { calls, injector };
}

describe('RobotjsInputInjector', () => {
  it('moves, then clicks', async () => {
    const { calls, injector } = setup();
    await injector.click(10, 20, 'right');
    expect(calls).toEqual(['move 10,20', 'mouse right']);
  });

  it('toggles and taps keys, spelling the Windows key like robotjs', async () => {
    const { calls, injector } = setup();
    await injector.keyDown('insert');
    await injector.keyTap('t');
    await injector.keyUp('insert');
    await injector.keyTap('win');
    expect(calls).toEqual(['toggle insert down', 'tap t', 'toggle insert up', 'tap command']);
  });

  it('spells the numpad keys like robotjs', async () => {
    const { calls, injector } = setup();
    const keys = ['0', '7', '9', 'plus', 'minus', 'multiply', 'decimal'] as const;
    for (const key of keys) await injector.keyTap(`numpad${key}`);
    expect(calls).toEqual(['0', '7', '9', '+', '-', '*', '.'].map((key) => `tap numpad_${key}`));
  });

  it('sends numpad Enter and Divide through the extended keyboard', async () => {
    const { calls, injector } = setup();
    await injector.keyTap('numpadenter');
    await injector.keyDown('numpaddivide');
    await injector.keyUp('numpaddivide');
    expect(calls).toEqual([
      'extended numpadenter down',
      'extended numpadenter up',
      'extended numpaddivide down',
      'extended numpaddivide up',
    ]);
    expect(injector.unsupportedReason('numpadenter')).toBeUndefined();
  });

  it('refuses numpad Enter and Divide without an extended keyboard, and only them', async () => {
    const { calls, injector } = setup({ extended: false });
    expect(injector.unsupportedReason('numpadenter')).toContain('needs koffi');
    expect(injector.unsupportedReason('numpaddivide')).toContain('numpaddivide');
    expect(injector.unsupportedReason('numpad7')).toBeUndefined();
    await expect(injector.keyTap('numpadenter')).rejects.toMatchObject({ kind: 'input-disabled' });
    expect(calls).toEqual([]);
  });

  it('rejects when robotjs throws', async () => {
    const injector = new RobotjsInputInjector({
      moveMouse: () => undefined,
      mouseClick: () => undefined,
      keyToggle: () => undefined,
      keyTap: () => {
        throw new Error('boom');
      },
    });
    await expect(injector.keyTap('a')).rejects.toThrow('boom');
  });
});
