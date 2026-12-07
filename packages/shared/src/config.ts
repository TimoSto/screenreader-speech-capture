import * as v from 'valibot';
import {
  CONFIG_RULES,
  isSupportedEncoding,
  NOT_BLANK_PATTERN,
  type ConfigRule,
  type ConfigRuleValue,
} from './rules/config-rules.js';
import { EXACT_VERSION_PATTERN, HOST_NAME_PATTERN } from './rules/limits.js';

/** The schema of a setting with `rule`, for one kind of `CONFIG_RULES`. */
function kindSchema(rule: ConfigRule): v.GenericSchema {
  switch (rule.kind) {
    case 'int':
      return v.pipe(v.number(), v.integer(), v.minValue(rule.min), v.maxValue(rule.max));
    case 'boolean':
      return v.boolean();
    case 'text':
      return v.pipe(v.string(), v.regex(NOT_BLANK_PATTERN), v.description('Not empty or blank.'));
    case 'encoding':
      return v.pipe(v.string(), v.check(isSupportedEncoding));
    case 'version':
      return v.pipe(v.string(), v.regex(EXACT_VERSION_PATTERN));
    case 'hostNames':
      return v.array(v.pipe(v.string(), v.regex(HOST_NAME_PATTERN)));
    case 'oneOf':
      return v.picklist(rule.values);
  }
}

type SectionSchema<S extends Record<string, ConfigRule>> = {
  [K in keyof S]: v.GenericSchema<ConfigRuleValue<S[K]>>;
};

/** The schemas of a section's settings, from their rules, with the descriptions given here. */
function sectionOf<S extends Record<string, ConfigRule>>(
  rules: S,
  descriptions: { readonly [K in keyof S]?: string } = {},
): SectionSchema<S> {
  return Object.fromEntries(
    Object.entries(rules).map(([key, rule]) => {
      const schema = rule.nullable ? v.nullable(kindSchema(rule)) : kindSchema(rule);
      const description = descriptions[key];
      return [key, description === undefined ? schema : v.pipe(schema, v.description(description))];
    }),
  ) as SectionSchema<S>;
}

const sections = {
  tcp: sectionOf(CONFIG_RULES.tcp, {
    encoding:
      "TextDecoder label of the socket voice's code page. Not `utf-16*`: lines are split on bytes.",
  }),
  http: sectionOf(CONFIG_RULES.http, {
    allowedHosts:
      "Host names the API answers to besides IP addresses, `localhost` and the machine's name. " +
      'Without port or scheme. `["*"]` accepts any name. Added in API 1.5.',
  }),
  playwright: sectionOf(CONFIG_RULES.playwright, {
    version: '`null` = bundled version. Otherwise an exact version like `1.65.1`.',
  }),
  mcp: sectionOf(CONFIG_RULES.mcp),
  buffer: sectionOf(CONFIG_RULES.buffer),
  log: sectionOf(CONFIG_RULES.log, {
    file: 'Bridge log file, `null` = default path.',
    consoleSpeech: 'Also write the speech text to the console.',
  }),
};

export const AllowedHostsSchema = sections.http.allowedHosts;

export const ServiceConfigSchema = v.object(sections.playwright);

export const McpConfigSchema = v.pipe(
  v.object(sections.mcp),
  v.description('No `version`: the bridge runs its bundled `@playwright/mcp`.'),
);

const configEntries = {
  tcp: v.object(sections.tcp),
  http: v.object(sections.http),
  playwright: ServiceConfigSchema,
  mcp: McpConfigSchema,
  buffer: v.object(sections.buffer),
  log: v.object(sections.log),
};

export const ConfigSchema = v.pipe(
  v.object(configEntries),
  v.description('The bridge configuration (docs/usage/configuration.md).'),
);

/** The bridge configuration (docs/usage/configuration.md). */
export type ConfigDto = v.InferOutput<typeof ConfigSchema>;

export const ConfigOverridesSchema = v.pipe(
  v.object({
    overrides: v.pipe(
      v.record(v.string(), v.string()),
      v.description(
        'Settings a flag or environment variable sets at startup, by their dotted path ' +
          '(`tcp.port`), with what sets each (`--tcp-port` or `SR_SPEECH_TCP_PORT`). They win ' +
          'over the config file on every start, so a saved value of them has no effect.',
      ),
    ),
  }),
  v.description('The settings the config file cannot change (`GET /config/overrides`).'),
);

export type ConfigOverridesDto = v.InferOutput<typeof ConfigOverridesSchema>;

/** A section with every setting optional and no others allowed. */
const patchOf = <T extends v.ObjectEntries>(entries: T) =>
  v.strictObject(
    Object.fromEntries(
      Object.entries(entries).map(([key, schema]) => [key, v.optional(schema)]),
    ) as {
      [K in keyof T]: v.OptionalSchema<T[K], undefined>;
    },
  );

export const ServiceConfigPatchSchema = patchOf(ServiceConfigSchema.entries);
export const McpConfigPatchSchema = patchOf(sections.mcp);

export const ConfigPatchSchema = v.pipe(
  v.strictObject({
    tcp: v.optional(patchOf(sections.tcp)),
    http: v.optional(patchOf(sections.http)),
    playwright: v.optional(ServiceConfigPatchSchema),
    mcp: v.optional(McpConfigPatchSchema),
    buffer: v.optional(patchOf(sections.buffer)),
    log: v.optional(patchOf(sections.log)),
  }),
  v.description(
    'Any subset of `Config` (`PUT /config`). Settings left out keep their value; unknown ones ' +
      'are rejected. Ranges as in `Config`.',
  ),
);

/** Body of `PUT /api/v1/config`: any subset of the configuration. */
export type ConfigPatchDto = v.InferOutput<typeof ConfigPatchSchema>;
