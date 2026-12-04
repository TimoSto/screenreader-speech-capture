import { BRIDGE_API_URL_ENV } from '@screenreader-speech-capture/shared';
import { expect, it } from 'vitest';
import { variables } from './env.js';

// `$app/env/private` exports each variable by its literal name, so `env.ts` can't use the constant.
it('reads the variable the bridge sets', () => {
  expect(Object.keys(variables)).toEqual([BRIDGE_API_URL_ENV]);
});
