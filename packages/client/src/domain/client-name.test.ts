import { describe, expect, it } from 'vitest';
import { envClientName } from './client-name.js';
import { ClientConfigError } from './errors.js';

describe('envClientName', () => {
  it.each([
    [undefined, undefined],
    ['', undefined],
    ['  ', undefined],
    [' checkout agent ', 'checkout agent'],
    ['x'.repeat(900), 'x'.repeat(900)],
  ])('reads %j', (raw, name) => {
    expect(envClientName(raw)).toBe(name);
  });

  // A header takes no other characters, and `fetch` would report it as an unreachable bridge.
  it.each(['Prüfer', 'a\nb', '\u{1F600}', 'x'.repeat(981)])('refuses %j', (raw) => {
    expect(() => envClientName(raw)).toThrow(ClientConfigError);
    expect(() => envClientName(raw)).toThrow('SR_SPEECH_CLIENT_NAME');
  });
});
