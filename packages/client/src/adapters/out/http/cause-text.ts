/** What went wrong with a request, from what `fetch` threw. */
export function causeText(cause: unknown): string | undefined {
  if (!(cause instanceof Error)) return undefined;
  // fetch wraps the socket error: `TypeError: fetch failed` with `cause: { code: 'ECONNREFUSED' }`.
  const inner: unknown = cause.cause;
  if (typeof inner === 'object' && inner !== null && 'code' in inner) return String(inner.code);
  // For example `bad port` for a port fetch refuses to use, or a timeout's abort reason.
  return inner instanceof Error ? inner.message : cause.message;
}
