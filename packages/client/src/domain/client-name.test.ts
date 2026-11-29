import { describe, expect, it } from 'vitest';
import {
  cliClientName,
  envClientName,
  fixtureClientName,
  libraryClientName,
} from './client-name.js';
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

describe('the name of a client', () => {
  const process = { host: 'vm', pid: 42 };

  it('of the library: the given one, then the environment, then host and process', () => {
    expect(libraryClientName('given', 'agent', process)).toBe('given');
    expect(libraryClientName(undefined, ' agent ', process)).toBe('agent');
    expect(libraryClientName(undefined, '', process)).toBe('vm pid 42');
  });

  it("doesn't read the environment's name when one is given", () => {
    expect(libraryClientName('given', 'Prüfer', process)).toBe('given');
  });

  it('of the CLI: the environment, then the host, whatever the process', () => {
    expect(cliClientName('agent', 'vm')).toBe('agent');
    expect(cliClientName(undefined, 'vm')).toBe('vm cli');
  });

  it('of the fixture: always with the process', () => {
    expect(fixtureClientName('agent', process)).toBe('agent pid 42');
    expect(fixtureClientName(undefined, process)).toBe('vm pid 42');
  });

  it.each([
    () => libraryClientName(undefined, 'Prüfer', process),
    () => cliClientName('Prüfer', 'vm'),
    () => fixtureClientName('Prüfer', process),
  ])('refuses an invalid one from the environment', (name) => {
    expect(name).toThrow(ClientConfigError);
  });
});
