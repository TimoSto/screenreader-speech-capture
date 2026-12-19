// What each setting of the bridge configuration may hold (docs/usage/configuration.md). One
// table, read by two: the API's schemas (`config.ts`) and the bridge's domain, which checks the
// config file, flags and `PUT /config` with it
// (docs/implementation/decisions.md#the-config-rules-are-one-table-read-twice).
import { CONFIG_LIMITS } from './limits.js';
import { LOG_LEVELS } from './vocabulary.js';

/** Not empty and not only blanks. */
export const NOT_BLANK_PATTERN = /\S/;

/**
 * A `TextDecoder` label other than UTF-16 (the framing splits the bytes on 0x0A first). Which
 * labels exist depends on the runtime's ICU data: Node's official builds have them all, a Node
 * built with `small-icu` or a browser may know fewer, so the UI can refuse a label the bridge takes.
 */
export function isSupportedEncoding(label: string): boolean {
  try {
    return !new TextDecoder(label).encoding.startsWith('utf-16');
  } catch {
    return false;
  }
}

/**
 * What one setting may hold. `nullable` also allows `null`. `addedIn` is the API version that
 * added the setting: every setting added after the answers were frozen has it, which makes it
 * optional in the `Config` answer (`openapi/freeze.test.ts`).
 *
 * - `int`: a whole number from `min` to `max`.
 * - `boolean`.
 * - `text`: a string that is not blank (`NOT_BLANK_PATTERN`).
 * - `encoding`: a string that `isSupportedEncoding` accepts.
 * - `version`: an exact npm version (`EXACT_VERSION_PATTERN`).
 * - `hostNames`: an array of host names (`HOST_NAME_PATTERN`).
 * - `oneOf`: one of `values`.
 */
export type ConfigRule = (
  | { readonly kind: 'int'; readonly min: number; readonly max: number }
  | { readonly kind: 'boolean' }
  | { readonly kind: 'text' }
  | { readonly kind: 'encoding' }
  | { readonly kind: 'version' }
  | { readonly kind: 'hostNames' }
  | { readonly kind: 'oneOf'; readonly values: readonly [string, ...string[]] }
) & { readonly nullable?: true; readonly addedIn?: `${number}.${number}` };

/** The value a setting with `rule` holds. */
export type ConfigRuleValue<R extends ConfigRule> =
  | (R extends { kind: 'int' }
      ? number
      : R extends { kind: 'boolean' }
        ? boolean
        : R extends { kind: 'hostNames' }
          ? string[]
          : R extends { kind: 'oneOf'; values: readonly (infer V)[] }
            ? V
            : string)
  | (R extends { nullable: true } ? null : never);

const text = { kind: 'text' } as const;
const boolean = { kind: 'boolean' } as const;
const port = { kind: 'int', ...CONFIG_LIMITS.port } as const;
const childPort = { kind: 'int', ...CONFIG_LIMITS.childPort } as const;

/**
 * Every setting by section. Plain data: what a kind means is up to its readers. The order counts
 * twice: it is the order of the properties in `docs/usage/openapi.yaml` (the freeze test notices a
 * change), and when a patch breaks several rules, the bridge names the first in this order
 * (`validate.test.ts`).
 */
export const CONFIG_RULES = {
  tcp: {
    host: text,
    port,
    encoding: { kind: 'encoding' },
    maxLineBytes: { kind: 'int', ...CONFIG_LIMITS.maxLineBytes },
  },
  http: { host: text, port, allowedHosts: { kind: 'hostNames' } },
  playwright: { enabled: boolean, port: childPort, version: { kind: 'version', nullable: true } },
  mcp: { enabled: boolean, port: childPort },
  buffer: { maxEntries: { kind: 'int', ...CONFIG_LIMITS.maxEntries } },
  log: {
    level: { kind: 'oneOf', values: LOG_LEVELS },
    file: { kind: 'text', nullable: true },
    consoleSpeech: boolean,
  },
} as const satisfies Record<string, Record<string, ConfigRule>>;

export type ConfigRules = typeof CONFIG_RULES;

/** What the bridge uses for a setting no file, flag or variable sets. The UI's texts name some. */
export const CONFIG_DEFAULTS = {
  tcp: { host: '127.0.0.1', port: 4449, encoding: 'windows-1252', maxLineBytes: 16384 },
  http: { host: '0.0.0.0', port: 5151, allowedHosts: [] },
  playwright: { enabled: true, port: 3000, version: null },
  mcp: { enabled: true, port: 8931 },
  buffer: { maxEntries: 10000 },
  log: { level: 'info', file: null, consoleSpeech: false },
} as const satisfies { [S in keyof ConfigRules]: Record<keyof ConfigRules[S], unknown> };
