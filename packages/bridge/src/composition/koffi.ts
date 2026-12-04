import type { KoffiApi } from '../adapters/out/win32/win32-bindings.js';

/** Loads `koffi`, an optional dependency: rejects where it is not installed or can't run. */
export async function loadKoffi(): Promise<KoffiApi> {
  const module = (await import('koffi')) as unknown as { default?: KoffiApi } & KoffiApi;
  return module.default ?? module;
}
