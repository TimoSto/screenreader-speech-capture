import { isHttpError } from '@sveltejs/kit';

/**
 * What a page's load reads from the bridge, or `null` when the bridge refused or didn't answer: the
 * page then says so itself instead of becoming an error page. Anything else is a bug in the UI, and
 * rejects, so that it reaches the log (`handleError`).
 */
export async function orNull<T>(read: Promise<T>): Promise<T | null> {
  try {
    return await read;
  } catch (cause) {
    if (isHttpError(cause)) return null;
    throw cause;
  }
}
