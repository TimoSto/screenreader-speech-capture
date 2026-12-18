import { errorMessage } from '@screenreader-speech-capture/shared/rules';

/** What an optional dependency gives: what was built on it, or why it is missing. */
export type Loaded<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly reason: string };

/**
 * Loads the optional dependency `name` and builds on it. Never rejects: without the package (not
 * installed, no binary for this platform, a build step that fails on it) the bridge runs on, and
 * `reason` says what is missing: the package itself, or what `build` needs of it.
 */
export async function loadOptional<M, T>(
  name: string,
  importModule: () => Promise<unknown>,
  build: (module: M) => T,
): Promise<Loaded<T>> {
  const off = (what: string, error: unknown) =>
    ({ ok: false, reason: `${name} ${what} (${errorMessage(error)})` }) as const;
  let module: { default?: M } & M;
  try {
    module = (await importModule()) as { default?: M } & M;
  } catch (error) {
    return off('could not be loaded', error);
  }
  try {
    // A CommonJS package has its exports on `default`.
    return { ok: true, value: build(module.default ?? module) };
  } catch (error) {
    return off('was loaded but could not be used', error);
  }
}
