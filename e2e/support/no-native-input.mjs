// Preloaded (`--import`, `nativeInput: 'off'`) into the bridge behind a UI that other machines reach: its optional native
// libraries fail to load, so it reports input and window focus as unavailable and can't type or move
// windows on this machine, whatever is asked of it.
import { registerHooks } from 'node:module';

const NATIVE = new Set(['@jitsi/robotjs', 'koffi']);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (NATIVE.has(specifier)) throw new Error('switched off for the screen reader tests');
    return nextResolve(specifier, context);
  },
});
