import { API_VERSION } from '@screenreader-speech-capture/shared';
import { describe, expect, it } from 'vitest';
import { API_SINCE, canGuardKeys, isOlderApi } from './api-features.js';

describe('API_SINCE', () => {
  it.each(Object.entries(API_SINCE))("has %s in the client's API version", (_name, since) => {
    expect(isOlderApi(API_VERSION, since)).toBe(false);
  });
});

describe('canGuardKeys', () => {
  it.each([
    ['1.32', true, true],
    ['1.33', true, true],
    ['1.31', true, false],
    ['1.32', false, false],
  ])('API %s, reads windows %s: %s', (apiVersion, available, can) => {
    expect(canGuardKeys(apiVersion, available)).toBe(can);
  });
});

it.each([
  ['1.9', '1.10', true],
  ['1.20', '1.21', true],
  ['1.21', '1.21', false],
  ['1.28', '1.3', false],
  // Another major version, or not a version: nothing can be said.
  ['2.0', '1.10', false],
  ['1', '1.10', false],
  ['', '1.10', false],
])('isOlderApi(%j, %j) is %s', (bridge, needed, older) => {
  expect(isOlderApi(bridge, needed)).toBe(older);
});
