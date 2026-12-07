import { CONFIG_RULES } from '@screenreader-speech-capture/shared/rules';
import { isPlainObject } from './plain-object.js';
import type { ConfigPatch } from './types.js';

// The config file may hold settings this bridge doesn't know, saved by a later release before a
// downgrade (docs/implementation/decisions.md#the-config-file-tolerates-unknown-settings). They
// are set aside before the file is checked, and put back when it is saved.

/** Sections and settings of a config file this bridge doesn't know, with their values. */
export type UnknownSettings = Readonly<Record<string, unknown>>;

export interface SplitSettings {
  /** The file without the unknown settings, still to be checked. */
  known: unknown;
  unknown: UnknownSettings;
  /** The unknown settings as `section` or `section.key`, in the file's order. */
  names: string[];
}

/**
 * Splits off the sections and settings a bridge doesn't know. Only the names decide: anything
 * that isn't an object (the file, a known section) and the values of known settings stay in
 * `known`, so the usual check still refuses them. A known section that is an empty list is left
 * out, as an empty section: releases before #589 took it for one, so a file may hold it.
 */
export function splitUnknownSettings(file: unknown): SplitSettings {
  if (!isPlainObject(file)) return { known: file, unknown: {}, names: [] };

  // Built from entries, so a key like `__proto__` is an own property, never a prototype.
  const known: [string, unknown][] = [];
  const unknown: [string, unknown][] = [];
  const names: string[] = [];
  for (const [section, values] of Object.entries(file)) {
    // `CONFIG_RULES` names the settings, as for `validatePatch`.
    if (!Object.hasOwn(CONFIG_RULES, section)) {
      unknown.push([section, values]);
      names.push(section);
      continue;
    }
    if (Array.isArray(values) && values.length === 0) continue;
    if (!isPlainObject(values)) {
      known.push([section, values]);
      continue;
    }
    const settings: object = CONFIG_RULES[section as keyof typeof CONFIG_RULES];
    const entries = Object.entries(values);
    known.push([
      section,
      Object.fromEntries(entries.filter(([key]) => Object.hasOwn(settings, key))),
    ]);
    const extra = entries.filter(([key]) => !Object.hasOwn(settings, key));
    if (extra.length === 0) continue;
    unknown.push([section, Object.fromEntries(extra)]);
    names.push(...extra.map(([key]) => `${section}.${key}`));
  }
  return { known: Object.fromEntries(known), unknown: Object.fromEntries(unknown), names };
}

/** The config file to save: its known settings with the unknown ones put back. */
export function withUnknownSettings(file: ConfigPatch, unknown: UnknownSettings): ConfigPatch {
  const result = new Map<string, unknown>(Object.entries(file));
  for (const [section, extra] of Object.entries(unknown)) {
    const values = result.get(section);
    // Only a known section can be in both, and then `extra` holds its unknown settings.
    result.set(
      section,
      isPlainObject(values) && isPlainObject(extra) ? { ...extra, ...values } : extra,
    );
  }
  return Object.fromEntries(result);
}
