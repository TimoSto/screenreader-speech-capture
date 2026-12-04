import { getContext } from 'svelte';
import type { Clipboard } from '#lib/core/instructions.js';
import type { createConfigStore } from '#lib/stores/config.svelte.js';
import type { createSessionsPaneStore } from '#lib/stores/sessions-pane.svelte.js';
import type { createSessionsStore } from '#lib/stores/sessions.svelte.js';
import type { createSpeechStore } from '#lib/stores/speech.svelte.js';
import type { createStatusStore } from '#lib/stores/status.svelte.js';
import type { createThemeStore } from '#lib/stores/theme.svelte.js';
import type { createVoiceCheckStore } from '#lib/stores/voice-check.svelte.js';

/**
 * What components get of the app. They read it here, so they don't import the composition
 * (`lib/composition.ts`) and with it the adapters.
 */
export interface AppStores {
  theme: ReturnType<typeof createThemeStore>;
  status: ReturnType<typeof createStatusStore>;
  config: ReturnType<typeof createConfigStore>;
  sessions: ReturnType<typeof createSessionsStore>;
  speech: ReturnType<typeof createSpeechStore>;
  voiceCheck: ReturnType<typeof createVoiceCheckStore>;
  sessionsPane: ReturnType<typeof createSessionsPaneStore>;
  /** A port without state, so there is no store around it. */
  clipboard: Clipboard;
}

/** The context key of the stores (component tests pass their own stores under it). */
export const APP_STORES = Symbol('app-stores');

/** The stores the root layout provided. Call it while a component initialises. */
export function appStores(): AppStores {
  const stores = getContext<AppStores | undefined>(APP_STORES);
  if (stores === undefined) throw new Error('appStores() needs provideAppStores() in a parent');
  return stores;
}
