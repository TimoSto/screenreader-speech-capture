import { describe, expect, it } from 'vitest';
import { ClientConfigError } from './errors.js';
import { runLabel } from './run-label.js';

describe('runLabel', () => {
  it.each([undefined, '', '  '])('names the Playwright run for %j', (raw) => {
    expect(runLabel(raw, 42)).toBe('playwright pid 42');
  });

  // The label travels in the request body, so any character goes.
  it.each([
    [' nightly-42 ', 'nightly-42'],
    ['Prüflauf 7', 'Prüflauf 7'],
    ['x'.repeat(1000), 'x'.repeat(1000)],
  ])('reads %j', (raw, label) => {
    expect(runLabel(raw, 42)).toBe(label);
  });

  it('refuses a label the bridge would refuse, naming the variable', () => {
    const read = () => runLabel('x'.repeat(1001), 42);
    expect(read).toThrow(ClientConfigError);
    expect(read).toThrow('SR_SPEECH_RUN must be at most 1000 characters, got 1001');
  });
});
