import { describe, expect, it } from 'vitest';
import { runServerArgs } from './playwright-server.js';

describe('runServerArgs', () => {
  it("listens on the runner's host and the port", () => {
    expect(runServerArgs('cli.js', '127.0.0.1', 3100)).toEqual([
      'cli.js',
      'run-server',
      '--port',
      '3100',
      '--host',
      '127.0.0.1',
    ]);
  });
});
