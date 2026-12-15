import { afterEach, describe, expect, it } from 'vitest';
import { BrowserSessionsPaneStorage } from './browser-sessions-pane-storage.js';

const clear = () => {
  document.cookie = 'sr-sessions-collapsed=; path=/; max-age=0';
};
afterEach(clear);

describe('BrowserSessionsPaneStorage', () => {
  it('keeps the latest choice in the cookie the Monitor load reads', () => {
    clear();
    const storage = new BrowserSessionsPaneStorage('/');
    storage.write(true);
    expect(document.cookie).toContain('sr-sessions-collapsed=1');
    storage.write(false);
    expect(document.cookie).toContain('sr-sessions-collapsed=0');
  });
});
