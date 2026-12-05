import type { ConfigPatchDto } from '@screenreader-speech-capture/shared';
import { describe, expectTypeOf, it } from 'vitest';
import type { ConfigField, ConfigPatch } from './types.js';

/** A type without `readonly`, and without the `?` and `undefined` of a setting left out. */
type Plain<T> = T extends readonly (infer Item)[]
  ? Plain<Item>[]
  : T extends object
    ? { -readonly [K in keyof T]-?: Plain<Exclude<T[K], undefined>> }
    : T;

describe('ConfigPatch', () => {
  // The compiler checks that the schema's output fits `Config` (`mergeConfig`); this also checks
  // that the schema has every setting and nothing else.
  it('has the settings and types of the schema that checks it', () => {
    expectTypeOf<Plain<ConfigPatch>>().toEqualTypeOf<Plain<ConfigPatchDto>>();
  });
});

describe('ConfigField', () => {
  it('names only real settings', () => {
    expectTypeOf<'tcp.port'>().toExtend<ConfigField>();
    expectTypeOf<'log.consoleSpeech'>().toExtend<ConfigField>();
    expectTypeOf<'tcp.prot'>().not.toExtend<ConfigField>();
    expectTypeOf<'http.encoding'>().not.toExtend<ConfigField>();
    expectTypeOf<'nope.port'>().not.toExtend<ConfigField>();
  });
});
