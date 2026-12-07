import { describe, expect, it } from 'vitest';
import { runServerArgs } from './playwright-server.js';

describe('runServerArgs', () => {
  it('listens on loopback only', () => {
    expect(runServerArgs('cli.js', 3100)).toEqual([
      'cli.js',
      'run-server',
      '--port',
      '3100',
      '--host',
      '127.0.0.1',
    ]);
  });
});
