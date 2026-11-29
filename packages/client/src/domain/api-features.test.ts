import { API_VERSION } from '@screenreader-speech-capture/shared';
import { describe, expect, it } from 'vitest';
import { API_SINCE, canGuardKeys } from './api-features.js';
import { isOlderApi } from './api-version.js';
import type { BridgeStatus } from './bridge-status.js';

const status = (apiVersion: string, available: boolean) =>
  ({ bridge: { apiVersion }, input: { focus: { available } } }) as BridgeStatus;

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
    expect(canGuardKeys(status(apiVersion, available))).toBe(can);
  });
});
