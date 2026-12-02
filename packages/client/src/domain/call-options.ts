/** What every call that talks to the bridge takes (docs/usage/client-api.md#cancelling). */
export interface CallOptions {
  /**
   * Gives up the call: it rejects with the signal's reason and the cursor doesn't move. A request
   * that was already sent may have been carried out, so keys and clicks may have been sent, partly.
   */
  signal?: AbortSignal | undefined;
}
