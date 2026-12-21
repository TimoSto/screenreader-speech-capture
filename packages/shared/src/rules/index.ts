// The rules behind the API contract: limits, patterns, value lists, paths and the behaviours
// bridge and client share. No dependencies and no wire format, so a domain model may use them: the
// cores of bridge and client import only this entry (`@screenreader-speech-capture/shared/rules`,
// docs/implementation/decisions.md#the-core-uses-the-contracts-rules-not-its-wire-format). The
// schemas build on them, never the other way round. The root entry re-exports everything here.
// One file isn't contract: `error-text.ts`, which every core needs and so lives where all may import
// it (docs/implementation/decisions.md#the-error-texts-live-in-sharedrules).
export * from './config-rules.js';
export * from './control-chars.js';
export * from './error-text.js';
export * from './key-chord.js';
export * from './limits.js';
export * from './labels.js';
export * from './quiet-window.js';
export * from './run-seq.js';
export * from './service-paths.js';
export * from './text-match.js';
export * from './vocabulary.js';
