import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  callerOf,
  clickTitle,
  expectWalkTitle,
  pressTitle,
  SAID_TITLE_MAX,
  saidTitle,
  walkTitle,
  walkToTitle,
} from './steps.js';

describe('step titles', () => {
  it('name the keys, the point and the walk', () => {
    expect(pressTitle('Tab')).toBe('press Tab');
    expect(pressTitle(['h', 'h'])).toBe('press h, h');
    expect(clickTitle({ x: 10, y: 20 })).toBe('click at 10, 20');
    expect(walkTitle('Tab', { max: 5 })).toBe('walk Tab, 5 presses');
    expect(walkTitle('Tab', { max: 1 })).toBe('walk Tab, 1 press');
    expect(walkTitle('Tab', { until: 'Save' })).toBe('walk Tab until "Save"');
    expect(walkTitle('d', { until: { words: 'Main' }, max: 3 })).toBe('walk d until words "Main"');
    expect(walkToTitle('Tab', /save/i)).toBe('walk Tab to /save/i');
    expect(expectWalkTitle('Tab', 3)).toBe('expect walk Tab, 3 stops');
    expect(expectWalkTitle('Tab', 1)).toBe('expect walk Tab, 1 stop');
  });

  it('quote what was said, cut when long', () => {
    expect(saidTitle('Save, button')).toBe('→ "Save, button"');
    expect(saidTitle('')).toBe('→ nothing said');
    const long = 'a'.repeat(SAID_TITLE_MAX + 5);
    expect(saidTitle(long)).toBe(`→ "${'a'.repeat(SAID_TITLE_MAX)}…"`);
  });
});

describe('callerOf', () => {
  const stack = (...frames: string[]) =>
    Object.assign(new Error('x'), { stack: ['Error: x', ...frames].join('\n') });

  it('reads the second frame, named or not, path or file URL', () => {
    expect(callerOf(stack('    at f (/a/fixture.ts:1:2)', '    at /a/b.spec.ts:81:3'))).toEqual({
      file: '/a/b.spec.ts',
      line: 81,
      column: 3,
    });
    expect(
      callerOf(
        stack('    at f (/a/fixture.ts:1:2)', '    at async helper (file:///a/b%20c.ts:7:9)'),
      ),
    ).toEqual({ file: '/a/b c.ts', line: 7, column: 9 });
  });

  it('gives undefined for a stack it cannot read', () => {
    expect(callerOf(stack('    at f (/a/fixture.ts:1:2)'))).toBeUndefined();
    expect(callerOf(stack('    at f (/a/fixture.ts:1:2)', '    at native'))).toBeUndefined();
  });

  it('finds the caller of a real function', () => {
    const where = () => callerOf(new Error());
    expect(where()?.file).toBe(fileURLToPath(import.meta.url));
  });
});
