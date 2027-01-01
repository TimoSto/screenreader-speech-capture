import { describe, expect, it } from 'vitest';
import type { BridgeStatus } from './bridge-status.js';
import { endOfSpeech, isOtherRun, SeqTrail } from './speech-position.js';

const at = (ms: number) => new Date(ms).toISOString();
const status = (startedAt: string, lastSeq: number | null, headSeq?: number) =>
  ({ bridge: { startedAt }, buffer: { lastSeq, headSeq } }) as BridgeStatus;

describe('endOfSpeech', () => {
  it('starts after the newest entry even when it was cleared', () => {
    expect(endOfSpeech(status(at(1000), 1002, 1005))).toEqual({ seq: 1005, run: at(1000) });
  });

  it('keeps the head when all entries have been cleared', () => {
    expect(endOfSpeech(status(at(1000), null, 1005))).toEqual({ seq: 1005, run: at(1000) });
  });

  it('is the newest entry', () => {
    expect(endOfSpeech(status(at(1000), 1005))).toEqual({ seq: 1005, run: at(1000) });
  });

  it("is right before the run's first seq with an empty buffer", () => {
    expect(endOfSpeech(status(at(1000), null))).toEqual({ seq: 999, run: at(1000) });
    expect(endOfSpeech(status(at(0), null))).toEqual({ seq: 0, run: at(0) });
  });
});

describe('isOtherRun', () => {
  it('compares the runs where the position knows its own', () => {
    expect(isOtherRun({ seq: 5, run: at(1000) }, at(1000))).toBe(false);
    expect(isOtherRun({ seq: 5000, run: at(1000) }, at(2000))).toBe(true);
  });

  it.each([
    [998, true],
    [999, false],
    [1500, false],
    // From the start, everything of any run counts.
    [0, false],
  ])('goes by the seq %s without it', (seq, other) => {
    expect(isOtherRun({ seq }, at(1000))).toBe(other);
  });
});

describe('SeqTrail', () => {
  const trail = (...seqs: number[]) => {
    const t = new SeqTrail(5);
    for (const seq of seqs) t.add(seq);
    return t;
  };

  it('has no gap while every seq comes, and knows the last one', () => {
    expect(trail()).toMatchObject({ last: 5, gap: false });
    expect(trail(6, 7)).toMatchObject({ last: 7, gap: false });
  });

  it.each([
    ['after the start', [7]],
    ['in between', [6, 8]],
    ['a seq of another run', [6, 3]],
  ])('has a gap: %s', (_name, seqs) => {
    expect(trail(...seqs).gap).toBe(true);
  });

  it('has a gap when the newest entries never came', () => {
    const t = trail(6);
    t.expectUpTo(6);
    expect(t.gap).toBe(false);
    t.expectUpTo(7);
    expect(t.gap).toBe(true);
  });
});
