// Preloaded (`--import`) into every e2e bridge that has native input: what it would type or click
// is recorded by `fake-robotjs.mjs` and never reaches this machine.
import * as nodeModule from 'node:module';
import { resolve } from './native-input-hooks.mjs';

// `registerHooks` is missing on the oldest Node the bridge accepts, where `register` runs the
// same hook off the main thread.
if (nodeModule.registerHooks) nodeModule.registerHooks({ resolve });
else nodeModule.register('./native-input-hooks.mjs', import.meta.url);
