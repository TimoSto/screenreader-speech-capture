import { describe, expect, it } from 'vitest';
import { ListenHostCheck } from './listen-host-check.js';

describe('ListenHostCheck', () => {
  const check = new ListenHostCheck();

  it('accepts a host of this machine', async () => {
    expect(await check.cannotListen('127.0.0.1')).toBeUndefined();
    expect(await check.cannotListen('0.0.0.0')).toBeUndefined();
  });

  it('says what is wrong with a host it cannot listen on', async () => {
    expect(await check.cannotListen('203.0.113.9')).toMatch(/^Cannot listen on 203\.0\.113\.9:0/);
    expect(await check.cannotListen('not a host!')).toMatch(/^Cannot listen on not a host!:0/);
  });
});
