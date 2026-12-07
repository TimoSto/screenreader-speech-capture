import {
  CONFIG_RULES,
  EXACT_VERSION_PATTERN,
  HOST_NAME_PATTERN,
  isSupportedEncoding,
  NOT_BLANK_PATTERN,
  type ConfigRule,
} from '@screenreader-speech-capture/shared/rules';
import { invalidField } from '../errors.js';
import { configFields, fromFields } from './fields.js';
import { isPlainObject } from './plain-object.js';
import type { CheckedConfigPatch } from './types.js';

/**
 * Checks a partial configuration (a request body, the config file, flags and environment
 * variables) against the shared `CONFIG_RULES` and returns it without `undefined` values. Throws
 * `invalid` naming the first invalid or unknown field (`details.field`): the settings in the
 * table's order, then an unknown one, section by section
 * (docs/implementation/decisions.md#the-config-rules-are-one-table-read-twice).
 */
export function validatePatch(patch: unknown): CheckedConfigPatch {
  if (patch === undefined || patch === null) return {} as CheckedConfigPatch;
  if (!isPlainObject(patch)) throw invalidField('config', 'must be an object');
  checkEntries(patch, CONFIG_RULES, '', (section, values, rules) => {
    if (!isPlainObject(values)) throw invalidField(section, 'must be an object');
    checkEntries(values, rules, `${section}.`, checkValue);
  });
  // Checked above; the brand is set here and nowhere outside the domain's config.
  return fromFields(configFields(patch)) as CheckedConfigPatch;
}

/**
 * Checks each entry of `object` that `rules` has and isn't `undefined` with `check`, then rejects
 * the first key `rules` doesn't have. Own keys only: `__proto__` or `toString` is unknown too.
 */
function checkEntries<R>(
  object: Record<string, unknown>,
  rules: Readonly<Record<string, R>>,
  prefix: string,
  check: (field: string, value: unknown, rule: R) => void,
): void {
  for (const [key, rule] of Object.entries(rules)) {
    const value = Object.hasOwn(object, key) ? object[key] : undefined;
    if (value !== undefined) check(`${prefix}${key}`, value, rule);
  }
  const unknown = Object.keys(object).find((key) => !Object.hasOwn(rules, key));
  if (unknown !== undefined) throw invalidField(`${prefix}${unknown}`, 'unknown field');
}

/** Throws `invalid` naming `field` (or an array's element) if `value` breaks `rule`. */
function checkValue(field: string, value: unknown, rule: ConfigRule): void {
  if (value === null && rule.nullable) return;
  const fail = (message: string, at = field) =>
    invalidField(at, rule.nullable ? `${message}, or null` : message);
  const isString = typeof value === 'string';
  switch (rule.kind) {
    case 'int':
      if (
        typeof value !== 'number' ||
        !Number.isInteger(value) ||
        value < rule.min ||
        value > rule.max
      ) {
        throw fail(`must be a whole number from ${rule.min} to ${rule.max}`);
      }
      return;
    case 'boolean':
      if (typeof value !== 'boolean') throw fail('must be true or false');
      return;
    case 'text':
      if (!isString || !NOT_BLANK_PATTERN.test(value)) throw fail('must be text, not blank');
      return;
    case 'encoding':
      if (!isString || !isSupportedEncoding(value)) {
        throw fail('must be a TextDecoder label other than utf-16, like windows-1252');
      }
      return;
    case 'version':
      if (!isString || !EXACT_VERSION_PATTERN.test(value)) {
        throw fail('must be an exact version like 1.65.1');
      }
      return;
    case 'oneOf':
      if (!isString || !rule.values.includes(value)) {
        throw fail(`must be ${rule.values.slice(0, -1).join(', ')} or ${rule.values.at(-1)}`);
      }
      return;
    case 'hostNames': {
      if (!Array.isArray(value)) throw fail('must be an array of host names');
      const bad = value.findIndex(
        (name) => typeof name !== 'string' || !HOST_NAME_PATTERN.test(name),
      );
      if (bad !== -1)
        throw fail('must be a host name without port or scheme, or *', `${field}.${bad}`);
      return;
    }
    default: {
      // A new kind without a case here would accept anything: the compiler refuses it.
      const unchecked: never = rule;
      return unchecked;
    }
  }
}
