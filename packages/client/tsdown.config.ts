import { join } from 'node:path';
import { packageDirsOf, readNotice, writeNotices } from '@screenreader-speech-capture/notices';
import { defineConfig, type UserConfig } from 'tsdown';

const common: UserConfig = {
  format: 'esm',
  platform: 'node',
  target: 'node22',
  // Declarations only need `src`: the default tsconfig also includes the tests and makes the dts step ~3x slower.
  tsconfig: 'tsconfig.build.json',
  // `shared` is private and never published: bundle it into the client.
  // `valibot` comes in with `shared` (the API contract's schemas), so users don't install it.
  // `@valibot/to-json-schema` turns the CLI's output schemas into JSON Schema for `--help --json`.
  // `yaml` reads the front matter of dossier files (`dossier validate`).
  // Anything else that would end up in the bundle fails the build.
  deps: {
    alwaysBundle: [/^@screenreader-speech-capture\/shared/],
    onlyBundle: ['valibot', '@valibot/to-json-schema', 'yaml'],
  },
};

export default defineConfig([
  {
    ...common,
    entry: { index: 'src/index.ts', playwright: 'src/playwright.ts', cli: 'src/bin/cli.ts' },
    dts: false,
    hooks: {
      // docs/implementation/development.md#third-party-notices
      'build:done': ({ options, chunks }) =>
        writeNotices(
          join(options.outDir, 'THIRD_PARTY_NOTICES.md'),
          'The client',
          packageDirsOf(
            chunks.flatMap((chunk) => ('moduleIds' in chunk ? chunk.moduleIds : [])),
          ).map(readNotice),
        ),
    },
  },
  {
    ...common,
    // Type declarations for the library and fixture entries (`exports.types`); the CLI is a bin and needs none.
    entry: { index: 'src/index.ts', playwright: 'src/playwright.ts' },
    dts: { dtsOnly: true, tsc: { eager: true } },
    clean: false,
    // Fail the build when the package would be broken for consumers (missing types, bad exports).
    publint: { level: 'error' },
    attw: { profile: 'esm-only', level: 'error' },
  },
]);
