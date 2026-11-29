import { expect, it } from 'vitest';
import { checkApiVersion, isOlderApi } from './api-version.js';
import { IncompatibleBridgeError } from './errors.js';

it('accepts the same major version, whatever the minor', () => {
  expect(() => checkApiVersion('1.0', '1.0')).not.toThrow();
  expect(() => checkApiVersion('1.9', '1.0')).not.toThrow();
  expect(() => checkApiVersion('1.0', '1.4')).not.toThrow();
});

it.each(['2.0', '0.9', 'v1', '1', ''])('rejects bridge API %j for client 1.0', (bridge) => {
  expect(() => checkApiVersion(bridge, '1.0')).toThrow(IncompatibleBridgeError);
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
