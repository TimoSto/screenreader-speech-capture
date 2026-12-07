import type { ConfigPatchDto } from '@screenreader-speech-capture/shared';
import type {
  ConfigRule,
  ConfigRules,
  ConfigRuleValue,
} from '@screenreader-speech-capture/shared/rules';
import { describe, expectTypeOf, it } from 'vitest';
import type { Config, ConfigField, ConfigPatch, ConfigSettings } from './types.js';

/** A type without `readonly`, and without the `?` and `undefined` of a setting left out. */
type Plain<T> = T extends readonly (infer Item)[]
  ? Plain<Item>[]
  : T extends object
    ? { -readonly [K in keyof T]-?: Plain<Exclude<T[K], undefined>> }
    : T;

/** The configuration `CONFIG_RULES` describes. */
type RulesConfig = {
  [S in keyof ConfigRules]: {
    [K in keyof ConfigRules[S]]: ConfigRules[S][K] extends ConfigRule
      ? ConfigRuleValue<ConfigRules[S][K]>
      : never;
  };
};

describe('ConfigPatch', () => {
  it('has the settings and types of the API schema', () => {
    expectTypeOf<Plain<ConfigPatch>>().toEqualTypeOf<Plain<ConfigPatchDto>>();
  });
});

describe('CONFIG_RULES', () => {
  // `validatePatch` checks with the table: a setting without a rule would be refused.
  it('has a rule for every setting and nothing else, with its type', () => {
    expectTypeOf<Plain<RulesConfig>>().toEqualTypeOf<Plain<ConfigSettings>>();
  });
});

describe('Config', () => {
  // Only `mergeConfig` and `DEFAULT_CONFIG` make one, so `settingsOf` may trust its settings.
  it('is not made from a plain object of settings', () => {
    expectTypeOf<ConfigSettings>().not.toExtend<Config>();
    expectTypeOf<Config>().toExtend<ConfigSettings>();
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
