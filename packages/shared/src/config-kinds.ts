// How the API's schemas read each kind of `CONFIG_RULES` (the domain's reading is
// `packages/bridge/src/domain/config/validate.ts`). Kept out of `index.ts`: not part of the contract.
import * as v from 'valibot';
import {
  isSupportedEncoding,
  NOT_BLANK_PATTERN,
  type ConfigRule,
  type ConfigRuleValue,
} from './rules/config-rules.js';
import { EXACT_VERSION_PATTERN, HOST_NAME_PATTERN } from './rules/limits.js';

export type Kind = ConfigRule['kind'];
/** The rule of a setting of kind `K`. */
export type RuleOf<K extends Kind> = Extract<ConfigRule, { kind: K }>;

/**
 * The schema of each kind of `CONFIG_RULES`, without `nullable`. Each builder keeps the type
 * valibot infers, so `config-kinds.test.ts` can compare it with `ConfigRuleValue`: the cast in
 * `sectionOf` relies on the two agreeing. A kind without a builder doesn't compile.
 */
export const KIND_SCHEMAS = {
  int: (rule: RuleOf<'int'>) =>
    v.pipe(v.number(), v.integer(), v.minValue(rule.min), v.maxValue(rule.max)),
  boolean: () => v.boolean(),
  text: () => v.pipe(v.string(), v.regex(NOT_BLANK_PATTERN), v.description('Not empty or blank.')),
  encoding: () => v.pipe(v.string(), v.check(isSupportedEncoding)),
  version: () => v.pipe(v.string(), v.regex(EXACT_VERSION_PATTERN)),
  hostNames: () => v.array(v.pipe(v.string(), v.regex(HOST_NAME_PATTERN))),
  oneOf: (rule: RuleOf<'oneOf'>) => v.picklist(rule.values),
} satisfies { [K in Kind]: (rule: RuleOf<K>) => v.GenericSchema };

/** The schema of a setting with `rule`. */
function kindSchema(rule: ConfigRule): v.GenericSchema {
  // `rule.kind` picks the builder, so the rule is the one it takes.
  const build = KIND_SCHEMAS[rule.kind] as (rule: ConfigRule) => v.GenericSchema;
  return build(rule);
}

export type SectionSchema<S extends Record<string, ConfigRule>> = {
  [K in keyof S]: S[K] extends { addedIn: string }
    ? v.OptionalSchema<v.GenericSchema<ConfigRuleValue<S[K]>>, undefined>
    : v.GenericSchema<ConfigRuleValue<S[K]>>;
};

/**
 * The schemas of a section's settings, from their rules, with the descriptions given here. A
 * setting with `addedIn` is optional in an answer, since an older bridge doesn't send it, and says
 * so in its description.
 */
export function sectionOf<S extends Record<string, ConfigRule>>(
  rules: S,
  descriptions: { readonly [K in keyof S]?: string } = {},
): SectionSchema<S> {
  return Object.fromEntries(
    Object.entries(rules).map(([key, rule]) => {
      let schema = rule.nullable ? v.nullable(kindSchema(rule)) : kindSchema(rule);
      const added = rule.addedIn === undefined ? undefined : `Added in API ${rule.addedIn}.`;
      const description = [descriptions[key], added].filter(Boolean).join(' ');
      if (description) schema = v.pipe(schema, v.description(description));
      return [key, added ? v.optional(schema) : schema];
    }),
  ) as SectionSchema<S>;
}
