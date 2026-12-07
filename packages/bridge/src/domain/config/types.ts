export { LOG_LEVELS, type LogLevel } from '@screenreader-speech-capture/shared/rules';
import type { LogLevel } from '@screenreader-speech-capture/shared/rules';

/** The bridge configuration. Documented in docs/usage/configuration.md. */
export interface Config {
  readonly tcp: {
    readonly host: string;
    readonly port: number;
    /** TextDecoder label of the code page the socket voice uses. */
    readonly encoding: string;
    readonly maxLineBytes: number;
  };
  readonly http: {
    readonly host: string;
    readonly port: number;
    /**
     * Host names the API answers to besides IP addresses, `localhost` and the machine's own name
     * (DNS rebinding protection, docs/usage/security.md). `*` accepts any name.
     */
    readonly allowedHosts: readonly string[];
  };
  readonly playwright: {
    readonly enabled: boolean;
    readonly port: number;
    readonly version: string | null;
  };
  /** No version: the bridge runs the `@playwright/mcp` it depends on. */
  readonly mcp: {
    readonly enabled: boolean;
    readonly port: number;
  };
  readonly buffer: { readonly maxEntries: number };
  readonly log: {
    readonly level: LogLevel;
    /** Bridge log file, `null` = default path. */
    readonly file: string | null;
    /** Also write the speech text to the console (feedback loop on the VM, see docs). */
    readonly consoleSpeech: boolean;
  };
}

export type ConfigPatch = { readonly [K in keyof Config]?: Partial<Config[K]> };

declare const checkedBrand: unique symbol;

/**
 * A `ConfigPatch` known to hold only valid settings: `validatePatch` returned it, or its values
 * come from a `Config` (`settingsOf`). Only that may change a `Config` (`mergeConfig`); a plain
 * object or a parsed file can't be passed for one without the check.
 *
 * `Config` itself carries no brand: `settingsOf` relies on every `Config` coming from
 * `DEFAULT_CONFIG` (tested against the rules) through `mergeConfig`. Only `domain/config` may
 * cast to this type (lint).
 */
export type CheckedConfigPatch = ConfigPatch & { readonly [checkedBrand]: true };

/** A `ConfigPatch` as it comes in (`validatePatch`): a section or setting left out may also be `undefined`. */
export type LooseConfigPatch = {
  readonly [S in keyof Config]?: SectionPatch<Config[S]> | undefined;
};

/** A section's settings, each optional; one left out may also be `undefined`. */
export type SectionPatch<T> = { readonly [K in keyof T]?: T[K] | undefined };

/**
 * One setting as `section.key`, for example `tcp.port`. Derived from `Config`, so a typo like
 * `tcp.prot` doesn't compile.
 */
export type ConfigField = {
  [S in keyof Config]: `${S}.${keyof Config[S] & string}`;
}[keyof Config];
