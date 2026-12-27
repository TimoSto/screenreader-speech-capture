import type { StatusDto } from '@screenreader-speech-capture/shared';
import { describe, expect, it } from 'vitest';
import { deriveChips, refreshResult } from './status.js';
import { statusWith } from '../../test/status.js';

function status(patch: Partial<StatusDto> = {}): StatusDto {
  const connections = [{ id: 1, voice: null, connectedAt: '2026-01-01T00:00:00.000Z' }];
  return statusWith({ tcp: { ...statusWith().tcp, connections }, ...patch });
}

const byId = (s: StatusDto | null, reachable = true) =>
  Object.fromEntries(deriveChips(s, reachable).map((chip) => [chip.id, chip]));

describe('deriveChips', () => {
  it('shows service versions, and crashed or failed as a warning', () => {
    const s = status();
    expect(byId(s).playwright).toMatchObject({ text: 'Playwright 1.65.0', tone: 'ok' });
    s.playwright.state = 'crashed';
    expect(byId(s).playwright).toMatchObject({
      text: 'Playwright 1.65.0 · crashed',
      tone: 'warning',
    });
    s.playwright.state = 'failed';
    expect(byId(s).playwright?.text).toBe('Playwright 1.65.0 · failed');
  });

  it('keeps a starting service neutral, with a red (down) icon', () => {
    const s = status();
    s.playwright.state = 'starting';
    expect(byId(s).playwright).toMatchObject({ tone: 'neutral', down: true });
    s.playwright.state = 'running';
    expect(byId(s).playwright?.down).toBeUndefined();
  });

  // In a small window the icon is all that shows, and its color alone must not tell the states apart.
  it('gives running, starting, a problem and an unreachable bridge different icons', () => {
    const s = status();
    const iconOf = (state: StatusDto['playwright']['state']) => {
      s.playwright.state = state;
      return byId(s).playwright?.icon;
    };
    expect(iconOf('failed')).toBe(iconOf('crashed'));
    const icons = [
      iconOf('running'),
      iconOf('starting'),
      iconOf('crashed'),
      byId(s, false).bridge?.icon,
    ];
    expect(icons).not.toContain(undefined);
    expect(new Set(icons).size).toBe(icons.length);
  });

  it('has no chip for a stopped service, and none for the session', () => {
    const s = status({ session: { current: { id: 7 }, count: 1 } as StatusDto['session'] });
    expect(Object.keys(byId(s))).toEqual(['playwright']);
    s.playwright.state = 'stopped';
    expect(deriveChips(s, true)).toEqual([]);
  });

  it('shows one error chip when the bridge is unreachable', () => {
    expect(deriveChips(status(), false)).toEqual([
      expect.objectContaining({ id: 'bridge', text: 'Bridge unreachable', tone: 'error' }),
    ]);
  });

  it('has no chips before the first answer', () => {
    expect(deriveChips(null, true)).toEqual([]);
  });
});

describe('refreshResult', () => {
  it('says that the bridge answered again', () => {
    expect(refreshResult(deriveChips(status(), true), true)).toBe('Bridge connected.');
  });

  it('names the problems after it', () => {
    const s = status();
    s.playwright.state = 'failed';
    expect(refreshResult(deriveChips(s, true), true)).toBe(
      'Bridge connected. Playwright 1.65.0, failed.',
    );
  });

  it('says when the bridge is still unreachable', () => {
    expect(refreshResult(deriveChips(status(), false), false)).toBe('Bridge still unreachable.');
  });
});
