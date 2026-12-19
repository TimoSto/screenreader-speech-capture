import * as v from 'valibot';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { sectionOf, type KIND_SCHEMAS, type Kind, type RuleOf } from './config-kinds.js';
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

describe('sectionOf', () => {
  const section = sectionOf(
    { old: { kind: 'boolean' }, fresh: { kind: 'boolean', addedIn: '1.99' } },
    { fresh: 'What it does.' },
  );
  const schema = v.object(section);

  it('makes a setting with `addedIn` optional, so an older bridge may leave it out', () => {
    expect(v.safeParse(schema, { old: true }).success).toBe(true);
    expect(v.safeParse(schema, { fresh: true }).success).toBe(false);
    expectTypeOf<v.InferOutput<typeof schema>>().toEqualTypeOf<{
      old: boolean;
      fresh?: boolean | undefined;
    }>();
  });

  it('names the version in the description', () => {
    expect(v.getDescription(section.fresh.wrapped)).toBe('What it does. Added in API 1.99.');
  });
});
