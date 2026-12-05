// Module resolve hook of `fake-native-input.mjs`: the bridge gets the recording fake instead of
// robotjs, and no koffi, so it can neither type nor move windows on this machine.
const FAKE_ROBOTJS = new URL('./fake-robotjs.mjs', import.meta.url).href;

/** @type {import('node:module').ResolveHookSync} */
export function resolve(specifier, context, nextResolve) {
  if (specifier === '@jitsi/robotjs') return { url: FAKE_ROBOTJS, shortCircuit: true };
  if (specifier === 'koffi') throw new Error('switched off for the e2e tests');
  return nextResolve(specifier, context);
}
