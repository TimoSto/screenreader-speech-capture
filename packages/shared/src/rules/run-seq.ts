/**
 * The first `seq` of a bridge run: its start time (`bridge.startedAt`) in milliseconds, so `seq`
 * keeps rising across restarts and a client can tell a position of an earlier run
 * (docs/implementation/decisions.md#seq-keeps-rising-across-restarts). The bridge numbers by it,
 * the client reads by it.
 */
export const firstSeqOfRun = (startedAtMs: number): number => startedAtMs;
