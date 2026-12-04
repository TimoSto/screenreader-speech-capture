import { describe, expect, it } from 'vitest';
import { findTargetWindow } from './native-input.js';

const windows = [
  { pid: 1, title: 'Other' },
  { pid: 2, title: '' },
  { pid: 3, title: 'Cart - Chromium' },
  { pid: 2, title: 'Checkout - Chromium' },
];
const tree = new Set([2, 3]);

describe('findTargetWindow', () => {
  it('takes the front-most window of the tree that has a title', () => {
    expect(findTargetWindow(windows, tree)?.title).toBe('Cart - Chromium');
  });

  it('takes the front-most one whose title contains the given one', () => {
    expect(findTargetWindow(windows, tree, 'Checkout')?.title).toBe('Checkout - Chromium');
    expect(findTargetWindow(windows, tree, 'Other')).toBeUndefined();
  });
});
