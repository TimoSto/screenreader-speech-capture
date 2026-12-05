// Stands in for `@jitsi/robotjs` in an e2e bridge: appends every call as a line of JSON
// (`[name, ...arguments]`) to the file in `SR_E2E_INPUT_LOG`. Writing is synchronous, so a call is
// in the file before the bridge answers the request that made it.
import { appendFileSync } from 'node:fs';

const log = process.env['SR_E2E_INPUT_LOG'];
if (!log) throw new Error('SR_E2E_INPUT_LOG is not set');

/** @param {...unknown} call */
const record = (...call) => appendFileSync(log, `${JSON.stringify(call)}\n`);

// The harness refuses a bridge without this line: it shows that the bridge got this module.
record('loaded');

export const moveMouse = (x, y) => record('moveMouse', x, y);
/** @param {...unknown} args */
export const mouseClick = (...args) => record('mouseClick', ...args);
export const keyToggle = (key, down) => record('keyToggle', key, down);
export const keyTap = (key) => record('keyTap', key);
