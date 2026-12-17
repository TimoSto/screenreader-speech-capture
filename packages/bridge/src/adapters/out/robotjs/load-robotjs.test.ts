import { describe, expect, it } from 'vitest';
import { MemoryLogger } from '../../../../test/fakes.js';
import { loadRobotjs } from './load-robotjs.js';

const robot = { keyTap: () => undefined };

describe('loadRobotjs', () => {
  it.each([
    ['the default export of a CommonJS module', { default: robot }],
    ['the module itself', robot],
  ])('gives %s', async (_name, module) => {
    const logger = new MemoryLogger();
    expect(await loadRobotjs(logger, () => Promise.resolve(module))).toEqual({
      ok: true,
      value: robot,
    });
    expect(logger.lines).toEqual(['info native input is available (robotjs)']);
  });

  it('says why when the module cannot be loaded', async () => {
    const logger = new MemoryLogger();
    const reason = '@jitsi/robotjs could not be loaded (no native build)';
    expect(await loadRobotjs(logger, () => Promise.reject(new Error('no native build')))).toEqual({
      ok: false,
      reason,
    });
    expect(logger.lines).toEqual([`warn native input is off: ${reason}`]);
  });
});
