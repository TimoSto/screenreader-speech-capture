import type { StatusApi } from '#lib/core/status.js';
import type { StatusDto } from '@screenreader-speech-capture/shared';

/** The bridge status: seeded by the page, read once on `init` and again on `retry()`. There is no polling. */
export function createStatusStore(api: StatusApi) {
  let status = $state<StatusDto | null>(null);
  let reachable = $state(true);
  let loading = $state(false);
  let inFlight: Promise<void> | null = null;

  function read(): Promise<void> {
    if (inFlight) return inFlight;
    loading = true;
    inFlight = api
      .fetch()
      .then((next) => {
        status = next;
        reachable = true;
      })
      .catch(() => {
        reachable = false; // the last known status stays, greyed out
      })
      .finally(() => {
        loading = false;
        inFlight = null;
      });
    return inFlight;
  }

  return {
    get status() {
      return status;
    },
    get reachable() {
      return reachable;
    },
    get loading() {
      return loading;
    },
    /** Shows the status the server rendered, so there is no flash. Does nothing once one is shown. */
    seed(next: StatusDto | null): void {
      if (next !== null && status === null) status = next;
    },
    /** Reads the status once. Call it in the browser only. */
    init(): void {
      void read();
    },
    /** The refresh button. */
    retry(): Promise<void> {
      return read();
    },
  };
}
