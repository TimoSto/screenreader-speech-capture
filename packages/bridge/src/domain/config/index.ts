// The bridge configuration: model, defaults, validation (the shared `CONFIG_RULES`) and field
// diffs. Import from here.
export { DEFAULT_CONFIG } from './defaults.js';
export {
  configFields,
  LISTEN_HOST_FIELDS,
  overriddenFields,
  sameSetting,
  settingsOf,
  showSetting,
} from './fields.js';
export { applyPatch, assertDistinctPorts, mergeConfig, mergePatch, startConfig } from './merge.js';
export { validatePatch } from './validate.js';
export {
  LOG_LEVELS,
  type Config,
  type CheckedConfigPatch,
  type ConfigField,
  type ConfigPatch,
  type LogLevel,
} from './types.js';
export { splitUnknownSettings, withUnknownSettings, type UnknownSettings } from './unknown.js';
