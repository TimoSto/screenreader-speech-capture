import { describe, expect, it } from 'vitest';
import { withFirstWithin } from './first-within.js';

describe('withFirstWithin', () => {
  it("adds the fixture's firstWithin to a call without one", () => {
    expect(withFirstWithin({ quietFor: 800 }, 5000)).toEqual({ quietFor: 800, firstWithin: 5000 });
  });

  it("keeps the call's own firstWithin", () => {
    expect(withFirstWithin({ firstWithin: 1000 }, 5000)).toEqual({ firstWithin: 1000 });
  });

  it('leaves the options as they are without the fixture option', () => {
    const options = { quietFor: 800 };
    expect(withFirstWithin(options, undefined)).toBe(options);
  });
});
