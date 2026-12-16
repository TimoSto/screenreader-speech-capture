import type {
  CheckedConfigPatch,
  Config,
  ConfigField,
  ConfigPatch,
  LooseConfigPatch,
} from './types.js';

/** The settings in a (partial) configuration, as `section.key` → value (`undefined` left out). */
export function configFields(config: LooseConfigPatch): Map<ConfigField, unknown> {
  const fields = new Map<ConfigField, unknown>();
  for (const [section, values] of Object.entries(config)) {
    for (const [key, value] of Object.entries(values ?? {})) {
      // `ConfigPatch` only has known sections and keys, so this is a real setting.
      if (value !== undefined) fields.set(`${section}.${key}` as ConfigField, value);
    }
  }
  return fields;
}

/** The inverse of `configFields`: `section.key` → value back into sections. */
export function fromFields(fields: Map<ConfigField, unknown>): ConfigPatch {
  const result: Record<string, Record<string, unknown>> = {};
  for (const [field, value] of fields) {
    const [section, key] = field.split('.') as [string, string];
    (result[section] ??= {})[key] = value;
  }
  return result;
}

/** `fields` of `config`, as a patch. Checked because a `Config`'s settings are (its brand). */
export function settingsOf(config: Config, fields: Iterable<ConfigField>): CheckedConfigPatch {
  const all = configFields(config);
  const picked = new Map([...fields].map((field) => [field, all.get(field)]));
  return fromFields(picked) as CheckedConfigPatch;
}

/** The settings that `overrides` (flags, environment) sets although the config file has them. */
export function overriddenFields(
  file: ConfigPatch,
  overrides: ConfigPatch,
): { field: ConfigField; file: unknown; override: unknown }[] {
  const inFile = configFields(file);
  return [...configFields(overrides)]
    .filter(([field]) => inFile.has(field))
    .map(([field, override]) => ({ field, file: inFile.get(field), override }));
}

/** The settings that name an address the bridge listens on: a saved one may not be usable here. */
export const LISTEN_HOST_FIELDS = [
  'tcp.host',
  'http.host',
] as const satisfies readonly ConfigField[];

/** A setting's value as text, for log lines and for comparing values. */
export const showSetting = (value: unknown) => JSON.stringify(value);

/** Whether two setting values are the same (deep, by their JSON text). */
export const sameSetting = (a: unknown, b: unknown) => showSetting(a) === showSetting(b);
