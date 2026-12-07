// The domain's config check and the API's `ConfigPatchSchema` read the same `CONFIG_RULES`; this
// keeps their readings of each kind in step
// (docs/implementation/decisions.md#the-config-rules-are-one-table-read-twice).
import { checkDto, ConfigPatchSchema } from '@screenreader-speech-capture/shared';
import { CONFIG_RULES, type ConfigRule } from '@screenreader-speech-capture/shared/rules';
import { describe, expect, it } from 'vitest';
import { AppError } from '../errors.js';
import { validatePatch } from './validate.js';

/** Values every setting is tried with, whatever its kind. */
const ANY = [null, true, false, 0, 1, -1, 1.5, NaN, Infinity, '', ' ', 'x', '1', [], {}, ['x']];

/** Values near the edges of a kind. */
function edges(rule: ConfigRule): unknown[] {
  switch (rule.kind) {
    case 'int':
      return [rule.min - 1, rule.min, rule.max, rule.max + 1, rule.min + 0.5];
    case 'boolean':
      return [];
    case 'text':
      return ['a', ' a ', '\t', 'bridge.log'];
    case 'encoding':
      return ['utf-8', 'windows-1252', 'shift_jis', 'utf-16le', 'UTF-16', 'klingon'];
    case 'version':
      return ['1.65.1', '1.57.0-beta-1', '1.65', 'latest', '^1.65.1', '1.65.1 && calc'];
    case 'hostNames':
      return [['*'], ['vm', 'a.example.test'], ['vm:80'], ['vm', 7], ['-vm'], [''], 'vm'];
    case 'oneOf':
      return [...rule.values, 'trace', rule.values[0].toUpperCase()];
  }
}

/** What the domain says about `patch`: accepted, or the field it names. */
function domain(patch: unknown): { ok: boolean; field?: unknown } {
  try {
    validatePatch(patch);
    return { ok: true };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return { ok: false, field: error.details?.field };
  }
}

/** What the schema says about `patch`, in the same form. */
function schema(patch: unknown): { ok: boolean; field?: unknown } {
  const checked = checkDto(ConfigPatchSchema, patch);
  return checked.ok ? { ok: true } : { ok: false, field: checked.field };
}

const settings = Object.entries(CONFIG_RULES).flatMap(([section, rules]) =>
  Object.entries(rules as Record<string, ConfigRule>).map(
    ([key, rule]) => [section, key, rule] as const,
  ),
);

// Each patch here breaks at most one thing, so both readers can only name that field. Which field
// comes first when several are wrong is the domain's own rule (`validate.test.ts`), not valibot's.
describe('the domain check and ConfigPatchSchema', () => {
  it.each(settings)('agree on every value of %s.%s', (section, key, rule) => {
    for (const value of [...ANY, ...edges(rule)]) {
      const patch = { [section]: { [key]: value } };
      expect({ value, ...domain(patch) }).toEqual({ value, ...schema(patch) });
    }
  });

  it.each(Object.keys(CONFIG_RULES))('agree on unknown and missing keys of %s', (section) => {
    for (const patch of [
      { [section]: {} },
      { [section]: { nope: 1 } },
      { [section]: 1 },
      { [section]: null },
      { [section]: 'x' },
      { nope: {} },
      {},
    ]) {
      expect({ patch, ...domain(patch) }).toEqual({ patch, ...schema(patch) });
    }
  });

  // Where the domain is stricter: valibot's `strictObject` takes an empty array as an empty
  // section. `PUT /config` and flags refuse it now; the config file still may hold one
  // (`splitUnknownSettings` leaves it out).
  it.each([{ tcp: [] }, { log: [] }])('differ on purpose for %j', (patch) => {
    expect(schema(patch).ok).toBe(true);
    expect(domain(patch).ok).toBe(false);
  });
});
