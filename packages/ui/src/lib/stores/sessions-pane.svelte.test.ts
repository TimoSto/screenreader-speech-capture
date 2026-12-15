import { describe, expect, it } from 'vitest';
import { parseCollapsed, serializeCollapsed } from '#lib/core/sessions-pane.js';
import { createSessionsPaneStore } from './sessions-pane.svelte.js';

function setup() {
  const saved: boolean[] = [];
  return { saved, store: createSessionsPaneStore({ write: (value) => saved.push(value) }) };
}

describe('createSessionsPaneStore', () => {
  it('starts expanded, and shows the saved choice once seeded', () => {
    const { store, saved } = setup();
    expect(store.collapsed).toBe(false);
    store.seed(true);
    expect(store.collapsed).toBe(true);
    expect(saved).toEqual([]);
  });

  it('toggles and saves', () => {
    const { store, saved } = setup();
    store.toggle();
    expect(store.collapsed).toBe(true);
    store.toggle();
    expect(store.collapsed).toBe(false);
    expect(saved).toEqual([true, false]);
  });

  it('keeps a choice made since when the page is opened again', () => {
    const { store } = setup();
    store.seed(false);
    store.toggle();
    store.seed(false);
    expect(store.collapsed).toBe(true);
  });
});

describe('parseCollapsed', () => {
  it('reads back what is saved, and takes anything else for expanded', () => {
    expect(parseCollapsed(serializeCollapsed(true))).toBe(true);
    expect(parseCollapsed(serializeCollapsed(false))).toBe(false);
    expect(parseCollapsed('x')).toBe(false);
    expect(parseCollapsed(undefined)).toBe(false);
  });
});
