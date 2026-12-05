/**
 * The first `seq` of a bridge run: its start time (`bridge.startedAt`) in milliseconds, so `seq`
 * keeps rising across restarts and a client can recognise a position from an earlier run
 * (docs/implementation/decisions.md#seq-keeps-rising-across-restarts). The bridge numbers entries
 * by this rule, and the client reads positions by it.
 */
export const firstSeqOfRun = (startedAtMs: number): number => startedAtMs;
