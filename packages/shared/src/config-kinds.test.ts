import type * as v from 'valibot';
import { describe, expectTypeOf, it } from 'vitest';
import type { KIND_SCHEMAS, Kind, RuleOf } from './config-kinds.js';
import type { ConfigRuleValue } from './rules/config-rules.js';

/** What valibot infers for each kind's schema. */
type Built = { [K in Kind]: v.InferOutput<ReturnType<(typeof KIND_SCHEMAS)[K]>> };
/** What `CONFIG_RULES` says each kind holds (the DTO types are built from it). */
type Declared = { [K in Kind]: ConfigRuleValue<RuleOf<K>> };

describe('KIND_SCHEMAS', () => {
  // `sectionOf` types the schemas with `ConfigRuleValue`; this keeps that honest.
  it('output what ConfigRuleValue says each kind holds', () => {
    expectTypeOf<Built>().toEqualTypeOf<Declared>();
  });
});
