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
    ['Prüfer', 'Prüfer'],
    ['x'.repeat(980), 'x'.repeat(980)],
  ])('reads %j', (raw, name) => {
    expect(envClientName(raw)).toBe(name);
  });

  // A header takes no other characters, and `fetch` would report it as an unreachable bridge.
  it.each(['Łukasz', 'a\nb', 'a\x7fb', 'a\x85b', '\u{1F600}', 'x'.repeat(981)])(
    'refuses %j',
    (raw) => {
      expect(() => envClientName(raw)).toThrow(ClientConfigError);
      expect(() => envClientName(raw)).toThrow('SR_SPEECH_CLIENT_NAME');
    },
  );
});

describe('the name of a client', () => {
  const process = { host: 'vm', pid: 42 };

  it('of the library: the given one, then the environment, then host and process', () => {
    expect(libraryClientName('given', 'agent', process)).toBe('given');
    expect(libraryClientName(undefined, ' agent ', process)).toBe('agent');
    expect(libraryClientName(undefined, '', process)).toBe('vm pid 42');
  });

  it("doesn't read the environment's name when one is given", () => {
    expect(libraryClientName('given', 'Łukasz', process)).toBe('given');
  });

  it.each([
    [' Prüfer ', 'Prüfer'],
    ['', 'agent'],
    ['  ', 'agent'],
    ['x'.repeat(1000), 'x'.repeat(1000)],
  ])('trims a given one and takes a blank one as unset: %j', (given, name) => {
    expect(libraryClientName(given, 'agent', process)).toBe(name);
  });

  it.each(['Łukasz', 'a\nb', 'x'.repeat(1001)])('refuses the given name %j', (given) => {
    expect(() => libraryClientName(given, undefined, process)).toThrow(ClientConfigError);
    expect(() => libraryClientName(given, undefined, process)).toThrow('clientName must be');
  });

  it('of the fixture is one the library takes, however long the environment made it', () => {
    const name = fixtureClientName('x'.repeat(980), { host: 'vm', pid: 4_194_304 });
    expect(libraryClientName(name, undefined, process)).toBe(name);
  });

  it.each([
    ['Łukasz-PC', '\\u{141}ukasz-PC'],
    ['ПК', '\\u{41f}\\u{41a}'],
    ['ЖЯ', '\\u{416}\\u{42f}'],
    ['a\ud800', 'a\\u{d800}'],
    ['Prüf-PC', 'Prüf-PC'],
  ])('escapes what a header cannot take in the host %j', (host, name) => {
    const client = { host, pid: 42 };
    expect(libraryClientName(undefined, undefined, client)).toBe(`${name} pid 42`);
    expect(cliClientName(undefined, host)).toBe(`${name} cli`);
    expect(fixtureClientName(undefined, client)).toBe(`${name} pid 42`);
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
    () => libraryClientName(undefined, 'Łukasz', process),
    () => cliClientName('Łukasz', 'vm'),
    () => fixtureClientName('Łukasz', process),
  ])('refuses an invalid one from the environment', (name) => {
    expect(name).toThrow(ClientConfigError);
  });
});
