import { describe, expect, it } from 'vitest';
import { CHILD_HOST } from '../adapters/common/net/child-host.js';
import { SERVICE_NAMES } from '../domain/child-service.js';
import { DEFAULT_CONFIG, mergeConfig } from '../domain/config/index.js';
import { supervisorSettings } from './services.js';

describe('supervisorSettings', () => {
  it('runs every service on loopback, whatever the interface the HTTP API listens on', () => {
    const config = mergeConfig(DEFAULT_CONFIG, { http: { host: '0.0.0.0' } });
    for (const name of SERVICE_NAMES) {
      expect(supervisorSettings(name, config).host).toBe(CHILD_HOST);
    }
    expect(CHILD_HOST).toBe('127.0.0.1');
  });
});
