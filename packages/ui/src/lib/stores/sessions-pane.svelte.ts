import type { SessionsPaneStorage } from '#lib/core/sessions-pane.js';

/** Whether the sessions pane is collapsed: seeded by the page with the saved choice. */
export function createSessionsPaneStore(storage: SessionsPaneStorage) {
  let collapsed = $state(false);
  let seeded = false;
  return {
    get collapsed() {
      return collapsed;
    },
    /**
     * Shows the saved choice the page's load read. Call it while the page renders, on the server
     * too. Only the first one counts: where nothing can be saved, the choice made since stays.
     */
    seed(saved: boolean) {
      if (seeded) return;
      seeded = true;
      collapsed = saved;
    },
    toggle() {
      collapsed = !collapsed;
      storage.write(collapsed);
    },
  };
}
