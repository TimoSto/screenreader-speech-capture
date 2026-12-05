import { checkDto, ConfigPatchSchema } from '@screenreader-speech-capture/shared';
import { invalidField } from '../errors.js';
import { configFields, fromFields } from './fields.js';
import { isPlainObject } from './plain-object.js';
import type { Config, ConfigField, ConfigPatch, LooseConfigPatch, SectionPatch } from './types.js';

/**
 * Applies a partial configuration to `base` after checking it like `validatePatch`.
 * Throws `INVALID_REQUEST` naming the first invalid or unknown field (`details.field`).
 */
export function mergeConfig(base: Config, patch: unknown): Config {
  if (patch === undefined || patch === null) return base;
  const checked = checkPatch(patch);
  return {
    tcp: mergeSection(base.tcp, checked.tcp),
    http: mergeSection(base.http, checked.http),
    playwright: mergeSection(base.playwright, checked.playwright),
    mcp: mergeSection(base.mcp, checked.mcp),
    buffer: mergeSection(base.buffer, checked.buffer),
    log: mergeSection(base.log, checked.log),
  };
}

/**
 * Checks a partial configuration (a request body, the config file) and returns it without
 * `undefined` values. Throws `INVALID_REQUEST` naming the field.
 */
export function validatePatch(patch: unknown): ConfigPatch {
  return fromFields(configFields(checkPatch(patch)));
}

/**
 * Checks a partial configuration against the shared `ConfigPatchSchema`, the only place that
 * knows the rules. Throws `INVALID_REQUEST` naming the first invalid or unknown field.
 */
function checkPatch(patch: unknown): LooseConfigPatch {
  if (patch === undefined || patch === null) return {};
  if (!isPlainObject(patch)) throw invalidField('config', 'must be an object');
  const checked = checkDto(ConfigPatchSchema, patch);
  if (!checked.ok) throw invalidField(checked.field, checked.message);
  return checked.value;
}

/** `patch`'s settings on top of `base`; one left out or `undefined` keeps its value. */
function mergeSection<T extends object>(base: T, patch: SectionPatch<T> | undefined): T {
  if (patch === undefined) return base;
  const merged = { ...base };
  for (const key of Object.keys(patch) as (keyof T)[]) {
    const value = patch[key];
    if (value === undefined) continue;
    // Copied, so a later change to the caller's array can't change the config.
    merged[key] = Array.isArray(value) ? (value.slice() as T[keyof T]) : value;
  }
  return merged;
}

/** `patch` on top of `base`, both partial configurations (for the config file's content). */
export function mergePatch(base: ConfigPatch, patch: ConfigPatch): ConfigPatch {
  return fromFields(new Map([...configFields(base), ...configFields(patch)]));
}

/**
 * Throws `INVALID_REQUEST` if two listeners of `config` would use the same port: the bridge's TCP
 * and HTTP ports and the ports of the enabled child services. A port `0` (any free port) can't
 * collide. Checked on the final configuration only: a patch alone doesn't know the other ports.
 * The error names `changed` if it is one of the two, else the later one.
 */
export function assertDistinctPorts(config: Config, changed?: ConfigField): void {
  const used = new Map<number, string>();
  const listeners: [string, number][] = [
    ['tcp.port', config.tcp.port],
    ['http.port', config.http.port],
  ];
  if (config.playwright.enabled) listeners.push(['playwright.port', config.playwright.port]);
  if (config.mcp.enabled) listeners.push(['mcp.port', config.mcp.port]);
  listeners.sort(([a], [b]) => Number(a === changed) - Number(b === changed));
  for (const [field, value] of listeners) {
    const other = used.get(value);
    if (value !== 0 && other !== undefined) {
      throw invalidField(field, `port ${value} is already used by ${other}`);
    }
    used.set(value, field);
  }
}
