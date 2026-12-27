import { describe, expect, it } from 'vitest';
import { DEFAULT_BRIDGE_URL, URL_SETTING, normalizeBridgeUrl } from './bridge-url.js';
import { overridesStored, pickValue } from './config-value.js';
import { ClientConfigError } from './errors.js';

describe('normalizeBridgeUrl', () => {
  it('strips trailing slashes and whitespace', () => {
    expect(normalizeBridgeUrl(' http://vm:5151/ ')).toBe('http://vm:5151');
    expect(normalizeBridgeUrl('https://host/prefix//')).toBe('https://host/prefix');
  });

  it.each(['vm:5151', 'ftp://vm', 'not a url', 'http://vm:5151/?a=1', 'http://vm#x'])(
    'rejects %s',
    (input) => {
      expect(() => normalizeBridgeUrl(input)).toThrow(ClientConfigError);
    },
  );

  it.each([
    'http://user:secret@vm:5151',
    'http://secret@vm',
    'http://:secret@vm',
    'ftp://u:secret@vm',
  ])('refuses the credentials in %s without repeating them', (input) => {
    const error = refusal(input);
    expect(error.message).toBe('SR_SPEECH_URL must not contain a user name or password');
  });

  // Not parsed as credentials, or not parsed at all.
  it.each(['user:secret@vm:5151', 'http://u:secret/w@vm', 'http://vm/?to=u:secret@vm'])(
    'does not repeat %s, which may contain credentials',
    (input) => {
      const error = refusal(input);
      expect(error.message).toContain('SR_SPEECH_URL');
      expect(error.message).not.toContain('secret');
      expect(error.cause).toBeUndefined();
    },
  );

  it('takes an @ in the path', () => {
    expect(normalizeBridgeUrl('http://vm/a@b')).toBe('http://vm/a@b');
  });

  function refusal(input: string): ClientConfigError {
    try {
      normalizeBridgeUrl(input, 'SR_SPEECH_URL');
    } catch (error) {
      expect(error).toBeInstanceOf(ClientConfigError);
      return error as ClientConfigError;
    }
    throw new Error(`${input} was accepted`);
  }
});

describe('pickValue for the bridge URL', () => {
  const all = { explicit: 'http://explicit:1/', env: 'http://env:1', stored: 'http://stored:1' };

  it('prefers the explicit value', () => {
    expect(pickValue(URL_SETTING, all)).toEqual({ value: 'http://explicit:1', source: 'explicit' });
  });

  it('then SR_SPEECH_URL', () => {
    expect(pickValue(URL_SETTING, { ...all, explicit: undefined })).toEqual({
      value: 'http://env:1',
      source: 'env',
    });
  });

  it('then the stored value', () => {
    expect(pickValue(URL_SETTING, { stored: all.stored, explicit: '', env: '' })).toEqual({
      value: 'http://stored:1',
      source: 'config',
    });
  });

  it('then the default', () => {
    expect(pickValue(URL_SETTING, {})).toEqual({ value: DEFAULT_BRIDGE_URL, source: 'default' });
  });

  it('names SR_SPEECH_URL when it is invalid', () => {
    expect(() => pickValue(URL_SETTING, { env: 'nope' })).toThrow(/SR_SPEECH_URL/);
  });

  it('overridesStored tells when the stored value cannot win', () => {
    expect(overridesStored({ env: 'http://env:1' })).toBe(true);
    expect(overridesStored({ explicit: '', env: '' })).toBe(false);
  });
});
