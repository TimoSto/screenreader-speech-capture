import { describe, expect, it } from 'vitest';
import { playwrightConnectOptions, playwrightEndpoint } from './playwright-endpoint.js';

describe('playwrightConnectOptions', () => {
  it('connects to the bridge and leaves exposeNetwork out by default', () => {
    expect(playwrightConnectOptions('http://vm:5151', undefined)).toEqual({
      wsEndpoint: 'ws://vm:5151/playwright',
    });
    expect(playwrightConnectOptions('http://vm:5151', '  ')).toEqual({
      wsEndpoint: 'ws://vm:5151/playwright',
    });
  });

  it('passes exposeNetwork on', () => {
    expect(playwrightConnectOptions('http://vm:5151', '<loopback>')).toEqual({
      wsEndpoint: 'ws://vm:5151/playwright',
      exposeNetwork: '<loopback>',
    });
  });
});

describe('playwrightEndpoint', () => {
  it('maps http to ws and https to wss', () => {
    expect(playwrightEndpoint('http://vm:5151')).toBe('ws://vm:5151/playwright');
    expect(playwrightEndpoint('https://vm.example')).toBe('wss://vm.example/playwright');
  });

  it('keeps a path prefix and ignores trailing slashes', () => {
    expect(playwrightEndpoint('http://vm:5151/bridge/')).toBe('ws://vm:5151/bridge/playwright');
  });
});
