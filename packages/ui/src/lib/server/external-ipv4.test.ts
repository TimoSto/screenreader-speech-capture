import type { NetworkInterfaceInfo } from 'node:os';
import { describe, expect, it } from 'vitest';
import { externalIPv4 } from './external-ipv4.js';

const info = (address: string, family: 'IPv4' | 'IPv6', internal = false) =>
  ({ address, family, internal }) as NetworkInterfaceInfo;

describe('externalIPv4', () => {
  it('leaves out loopback and IPv6', () => {
    const interfaces = {
      lo: [info('127.0.0.1', 'IPv4', true)],
      eth0: [info('fe80::1', 'IPv6'), info('192.0.2.4', 'IPv4')],
      gone: undefined,
      eth1: [info('198.51.100.7', 'IPv4')],
    };
    expect(externalIPv4(interfaces)).toEqual(['192.0.2.4', '198.51.100.7']);
  });
});
