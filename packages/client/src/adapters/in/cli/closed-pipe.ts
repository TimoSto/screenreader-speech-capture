/**
 * Watches a standard stream for a reader that closed its end (`speech --json | head -c 100`). That
 * is no failure of the command, which ends with its own exit code; the returned signal aborts then,
 * for a command that only runs to write (`tail`). Any other write error is thrown.
 */
export function closedPipe(stream: Pick<NodeJS.EventEmitter, 'on'>): AbortSignal {
  const closed = new AbortController();
  // `on`, not `once`: every later write fails the same way.
  stream.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EPIPE') throw error;
    closed.abort();
  });
  return closed.signal;
}
