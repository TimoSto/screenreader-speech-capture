import { describe, expect, it } from 'vitest';
import { workersWarning } from './workers-warning.js';

describe('workersWarning', () => {
  it('says nothing for one worker', () => {
    expect(workersWarning(1)).toBeUndefined();
  });

  it('warns that more workers share one screen reader', () => {
    expect(workersWarning(4)).toContain('workers: 4');
    expect(workersWarning(4)).toContain('workers: 1');
  });
});
