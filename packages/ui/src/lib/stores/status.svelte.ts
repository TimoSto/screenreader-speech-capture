import type { StatusApi } from '#lib/core/status.js';
import type { StatusDto } from '@screenreader-speech-capture/shared';

/** The bridge status: seeded by the root layout, read once on `init` and again on `refresh()`. There is no polling. */
export function createStatusStore(api: StatusApi) {
  let status = $state<StatusDto | null>(null);
  let reachable = $state(true);
  let reading = $state(false);
  let inFlight: Promise<void> | null = null;

  function read(): Promise<void> {
    if (inFlight) return inFlight;
    reading = true;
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
        reading = false;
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
    /** Whether a read of the status is under way. */
    get reading() {
      return reading;
    },
    /** Shows the status the server rendered, so there is no flash. Does nothing once one is shown. */
    seed(next: StatusDto | null): void {
      if (next !== null && status === null) status = next;
    },
    /** Reads the status once. Call it in the browser only. */
    init(): void {
      void read();
    },
    /** Reads the status now (also after a failed read, to try again). */
    refresh(): Promise<void> {
      return read();
    },
  };
}
