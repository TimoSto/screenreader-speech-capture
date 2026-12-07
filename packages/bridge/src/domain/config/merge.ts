import { invalidField } from '../errors.js';
import { configFields, fromFields } from './fields.js';
import type { Config, ConfigField, ConfigPatch, SectionPatch } from './types.js';

/**
 * `patch` on top of `base`. The patch is checked (`validatePatch`): data from outside comes in
 * only through that.
 */
export function mergeConfig(base: Config, patch: ConfigPatch): Config {
  return {
    tcp: mergeSection(base.tcp, patch.tcp),
    http: mergeSection(base.http, patch.http),
    playwright: mergeSection(base.playwright, patch.playwright),
    mcp: mergeSection(base.mcp, patch.mcp),
    buffer: mergeSection(base.buffer, patch.buffer),
    log: mergeSection(base.log, patch.log),
  };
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
 * Throws `invalid` if two listeners of `config` would use the same port: the bridge's TCP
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
