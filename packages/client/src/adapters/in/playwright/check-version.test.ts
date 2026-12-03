import { httpError } from '../../out/http/http-error.js';
import { describe, expect, it } from 'vitest';
import { FakeBridgeApi } from '../../../../test/fakes.js';
import {
  BridgeUnreachableError,
  IncompatibleBridgeError,
  INVALID_RESPONSE,
  PlaywrightVersionError,
} from '../../../domain/errors.js';
import type { ServiceStatus } from '../../../domain/bridge-status.js';
import { checkServerVersion } from './check-version.js';

/** A status source whose Playwright server is in `state`, on version 1.65.0. */
function bridge(state: ServiceStatus['state']) {
  const api = new FakeBridgeApi();
  return {
    status: async () => {
      const status = await api.status();
      return { ...status, playwright: { ...status.playwright, state } };
    },
  };
}

describe('checkServerVersion', () => {
  it.each(['running', 'starting', 'crashed', 'failed'] as const)(
    'refuses another version while the server is %s',
    async (state) => {
      await expect(checkServerVersion(bridge(state), '1.62.0')).rejects.toThrow(
        PlaywrightVersionError,
      );
      await expect(checkServerVersion(bridge(state), '1.65.9')).resolves.toBeUndefined();
    },
  );

  it('leaves a disabled server to the connection, which says that it is disabled', async () => {
    await expect(checkServerVersion(bridge('stopped'), '1.62.0')).resolves.toBeUndefined();
  });

  // The check must never fail a setup that connects: other fixtures report these themselves.
  it.each([
    new BridgeUnreachableError('http://vm:5151'),
    httpError(200, INVALID_RESPONSE, 'an older bridge'),
    new IncompatibleBridgeError('2.0', '1.26'),
  ])('skips when the status can not be read (%s)', async (error) => {
    const speech = { status: () => Promise.reject(error) };
    await expect(checkServerVersion(speech, '1.62.0')).resolves.toBeUndefined();
  });
});
