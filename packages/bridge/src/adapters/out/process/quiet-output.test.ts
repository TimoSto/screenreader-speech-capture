import { describe, expect, it } from 'vitest';
import { MemoryLogger } from '../../../../test/fakes.js';
import { listeningLine, quietOutput } from './quiet-output.js';

describe('quietOutput', () => {
  it('demotes only the "Listening on" line of the Playwright server', () => {
    const inner = new MemoryLogger();
    const out = quietOutput(inner, listeningLine);
    out.info('Listening on ws://127.0.0.1:3000/');
    out.info('next line');
    expect(inner.lines).toEqual(['debug Listening on ws://127.0.0.1:3000/', 'info next line']);
  });
});
