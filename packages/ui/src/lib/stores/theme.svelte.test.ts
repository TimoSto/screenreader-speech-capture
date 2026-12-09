import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, type Theme, type ThemeStorage } from '#lib/core/theme.js';
import { createThemeStore } from './theme.svelte.js';

function memoryStorage(saved: Theme | null): ThemeStorage & { written: Theme[] } {
  const written: Theme[] = [];
  return { written, read: () => saved, write: (theme) => written.push(theme) };
}

describe('createThemeStore', () => {
  it('shows the default until init reads the saved choice', () => {
    const store = createThemeStore(memoryStorage('dark'));
    expect(store.current).toBe(DEFAULT_THEME);
    store.init();
    expect(store.current).toBe('dark');
  });

  it('keeps the default when nothing is saved', () => {
    const store = createThemeStore(memoryStorage(null));
    store.init();
    expect(store.current).toBe(DEFAULT_THEME);
  });

  it('applies and saves a choice', () => {
    const storage = memoryStorage(null);
    const store = createThemeStore(storage);
    store.set('high-contrast');
    expect(store.current).toBe('high-contrast');
    expect(storage.written).toEqual(['high-contrast']);
  });
});
