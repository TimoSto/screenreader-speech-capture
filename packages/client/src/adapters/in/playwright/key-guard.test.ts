import { describe, expect, it } from 'vitest';
import type { BridgeStatus } from '../../../domain/bridge-status.js';
import { keyGuard } from './key-guard.js';

function speech(apiVersion = '1.32', available = true) {
  const asked = { count: 0 };
  const status = () => {
    asked.count++;
    return Promise.resolve({
      bridge: { apiVersion },
      input: { focus: { available } },
    } as BridgeStatus);
  };
  return { status, asked };
}

describe('keyGuard', () => {
  it('requires the Playwright browser, asking the bridge once', async () => {
    const bridge = speech();
    const options = keyGuard(bridge, true);
    expect(await options()).toEqual({ expectedTarget: 'playwright' });
    expect(await options({ delayMs: 5 })).toEqual({ delayMs: 5, expectedTarget: 'playwright' });
    expect(bridge.asked.count).toBe(1);
  });

  it.each(['any', 'mcp'] as const)('keeps what a call says (%s)', async (expectedTarget) => {
    const bridge = speech();
    expect(await keyGuard(bridge, true)({ expectedTarget })).toEqual({ expectedTarget });
    expect(bridge.asked.count).toBe(0);
  });

  it('adds nothing when turned off', async () => {
    const bridge = speech();
    expect(await keyGuard(bridge, false)({ delayMs: 5 })).toEqual({ delayMs: 5 });
    expect(bridge.asked.count).toBe(0);
  });

  it.each([
    ['is older than API 1.32', '1.31', true],
    ['cannot read windows', '1.32', false],
  ])('adds nothing when the bridge %s', async (_what, apiVersion, available) => {
    expect(await keyGuard(speech(apiVersion, available), true)()).toEqual({});
  });

  it('asks again after a question that failed', async () => {
    const bridge = speech();
    let failures = 1;
    const status = () =>
      failures-- > 0 ? Promise.reject(new Error('unreachable')) : bridge.status();
    const options = keyGuard({ status }, true);
    await expect(options()).rejects.toThrow('unreachable');
    expect(await options()).toEqual({ expectedTarget: 'playwright' });
  });

  it("gives the question the call's signal, and keeps it in the options", async () => {
    const asked: (AbortSignal | undefined)[] = [];
    const bridge = speech();
    const status: typeof bridge.status = (call?: { signal?: AbortSignal | undefined }) => {
      asked.push(call?.signal);
      return bridge.status();
    };
    const { signal } = new AbortController();
    expect(await keyGuard({ status }, true)({ signal })).toEqual({
      signal,
      expectedTarget: 'playwright',
    });
    expect(asked).toEqual([signal]);
  });
});
