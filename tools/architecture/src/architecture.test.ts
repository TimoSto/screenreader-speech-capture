import { ESLint } from 'eslint';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Pins the architecture rules of eslint.config.js (docs/implementation/architecture.md#bridge-hexagonal-ports--adapters):
 * a rule that silently stops matching looks just like a rule that holds, since lint stays clean.
 * Each case lints a snippet as if it were a file of a layer (the file need not exist) and expects
 * the rules that must fire, or none.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const LAYERS = 'architecture/layers';
const IMPORTS = 'no-restricted-imports';
const GLOBALS = 'no-restricted-globals';
const PROPERTIES = 'no-restricted-properties';
const SYNTAX = 'no-restricted-syntax';
const NO_CYCLE = 'architecture/no-cycle';
const RULES = new Set([LAYERS, IMPORTS, GLOBALS, PROPERTIES, SYNTAX, NO_CYCLE]);

interface Case {
  file: string;
  code: string;
  /** The rules that must report, in any order; empty: the code must pass. */
  rules: string[];
}

const SHARED = '@screenreader-speech-capture/shared';
const bridge = (file: string) => `packages/bridge/src/${file}`;
const client = (file: string) => `packages/client/src/${file}`;
const ui = (file: string) => `packages/ui/src/${file}`;

const cases: Record<string, Case[]> = {
  'the hexagon layers (bridge and client)': [
    { file: bridge('domain/session.ts'), code: "import './label.js';", rules: [] },
    {
      file: bridge('domain/session.ts'),
      code: `import { API_LIMITS } from '${SHARED}/rules';`,
      rules: [],
    },
    {
      file: bridge('domain/session.ts'),
      code: "import '../application/ports/in/speech.js';",
      rules: [LAYERS],
    },
    {
      file: bridge('domain/session.ts'),
      code: "import '../adapters/out/clock/x.js';",
      rules: [LAYERS],
    },
    { file: bridge('domain/session.ts'), code: "import '../main.js';", rules: [LAYERS, NO_CYCLE] },
    {
      file: bridge('domain/session.ts'),
      code: "import '../bin/cli.js';",
      rules: [LAYERS, NO_CYCLE],
    },
    {
      file: bridge('domain/session.ts'),
      code: "export * from '../composition/x.js';",
      rules: [LAYERS],
    },
    { file: client('domain/run-label.ts'), code: "import '../index.js';", rules: [LAYERS] },
    {
      file: client('domain/run-label.ts'),
      code: "import '../playwright.js';",
      rules: [LAYERS, NO_CYCLE],
    },
    // A type-level `import('…')` is a dependency too, not only `import` / `import type`.
    {
      file: bridge('domain/session.ts'),
      code: "export type X = import('../adapters/out/robotjs/x.js').X;",
      rules: [LAYERS],
    },
    {
      file: client('application/services/x.ts'),
      code: "export type X = typeof import('../../adapters/out/http/x.js');",
      rules: [LAYERS],
    },
    {
      file: bridge('domain/session.ts'),
      code: "export type X = import('./label.js').X;",
      rules: [],
    },
    { file: bridge('domain/x.mts'), code: "import '../adapters/x.js';", rules: [LAYERS] },
    { file: bridge('domain/x.cts'), code: "import '../adapters/x.js';", rules: [LAYERS] },
    { file: bridge('application/services/x.ts'), code: "import '../../domain/x.js';", rules: [] },
    { file: bridge('application/services/x.ts'), code: "import '../shared/x.js';", rules: [] },
    {
      file: bridge('application/services/x.ts'),
      code: "import '../../adapters/in/x.js';",
      rules: [LAYERS],
    },
    // In-ports and out-ports share types through the domain, never each other.
    { file: bridge('application/ports/in/x.ts'), code: "import './y.js';", rules: [] },
    { file: bridge('application/ports/in/x.ts'), code: "import '../out/x.js';", rules: [LAYERS] },
    { file: bridge('application/ports/out/x.ts'), code: "import '../in/x.js';", rules: [LAYERS] },
    { file: client('application/ports/out/x.ts'), code: "import '../in/x.js';", rules: [LAYERS] },
    {
      file: bridge('application/ports/out/x.ts'),
      code: "import '../../../domain/x.js';",
      rules: [],
    },
    {
      file: bridge('application/ports/in/x.ts'),
      code: "import '../../services/x.js';",
      rules: [LAYERS],
    },
    {
      file: client('application/ports/in/x.ts'),
      code: "import '../../shared/x.js';",
      rules: [LAYERS],
    },
    {
      file: bridge('adapters/in/http/x.ts'),
      code: "import '../../../application/ports/in/x.js';",
      rules: [],
    },
    {
      file: bridge('adapters/in/http/x.ts'),
      code: "import '../../common/net/listen.js';",
      rules: [],
    },
    {
      file: bridge('adapters/in/http/x.ts'),
      code: "import '../../../application/services/x.js';",
      rules: [LAYERS],
    },
    {
      file: bridge('adapters/in/http/x.ts'),
      code: "import '../../out/clock/x.js';",
      rules: [LAYERS],
    },
    {
      file: client('adapters/out/http/x.ts'),
      code: "import '../../in/cli/x.js';",
      rules: [LAYERS],
    },
    { file: bridge('adapters/common/net/x.ts'), code: "import '../../out/x.js';", rules: [LAYERS] },
    // Driven adapters and the common helpers see out-ports only, never in-ports.
    {
      file: bridge('adapters/out/log/x.ts'),
      code: "import '../../../application/ports/out/x.js';",
      rules: [],
    },
    {
      file: bridge('adapters/out/log/x.ts'),
      code: "import '../../../application/ports/in/x.js';",
      rules: [LAYERS],
    },
    {
      file: client('adapters/out/http/x.ts'),
      code: "import '../../../application/ports/in/x.js';",
      rules: [LAYERS],
    },
    {
      file: bridge('adapters/common/net/x.ts'),
      code: "import '../../../application/ports/out/logger.js';",
      rules: [],
    },
    {
      file: bridge('adapters/common/net/x.ts'),
      code: "import '../../../application/ports/out/listener.js';",
      rules: [],
    },
    {
      file: bridge('adapters/common/net/x.ts'),
      code: "import '../../../application/ports/out/config-store.js';",
      rules: [LAYERS],
    },
    {
      file: bridge('adapters/common/net/x.ts'),
      code: "import '../../../application/ports/in/x.js';",
      rules: [LAYERS],
    },
    // application/contracts: the interfaces between services, which no port or adapter sees.
    {
      file: bridge('application/services/x.ts'),
      code: "import '../contracts/x.js';",
      rules: [],
    },
    { file: bridge('application/contracts/x.ts'), code: "import '../ports/out/x.js';", rules: [] },
    {
      file: bridge('application/contracts/x.ts'),
      code: "import '../services/x.js';",
      rules: [],
    },
    {
      file: bridge('composition/x.ts'),
      code: "import '../application/contracts/x.js';",
      rules: [],
    },
    {
      file: bridge('application/ports/in/x.ts'),
      code: "import '../../contracts/x.js';",
      rules: [LAYERS],
    },
    {
      file: bridge('adapters/in/http/x.ts'),
      code: "import '../../../application/contracts/x.js';",
      rules: [LAYERS],
    },
    {
      file: bridge('adapters/out/clock/x.ts'),
      code: "import '../../../application/contracts/x.js';",
      rules: [LAYERS],
    },
    {
      file: bridge('adapters/common/net/x.ts'),
      code: "import '../../../application/contracts/x.js';",
      rules: [LAYERS],
    },
    // Driving adapters: their own folder and the HTTP server's interfaces for what it hosts.
    { file: bridge('adapters/in/http/x.ts'), code: "import './routes/y.js';", rules: [] },
    {
      file: bridge('adapters/in/service-proxy/x.ts'),
      code: "import '../http/pass-through.js';",
      rules: [],
    },
    { file: bridge('adapters/in/web-ui/x.ts'), code: "import '../http/ui-handler.js';", rules: [] },
    {
      file: bridge('adapters/in/service-proxy/x.ts'),
      code: "import '../http/errors.js';",
      rules: [LAYERS],
    },
    {
      file: bridge('adapters/in/http/x.ts'),
      code: "import '../service-proxy/service-proxy.js';",
      rules: [LAYERS],
    },
    {
      file: bridge('adapters/in/http/x.ts'),
      code: "import '../web-ui/ui-mount.js';",
      rules: [LAYERS],
    },
    { file: bridge('adapters/in/tcp/x.ts'), code: "import '../http/y.js';", rules: [LAYERS] },
    { file: client('adapters/in/playwright/x.ts'), code: "import '../cli/y.js';", rules: [LAYERS] },
    // The client's driving adapters get in-ports only; the bridge's also need out-ports.
    {
      file: client('adapters/in/cli/x.ts'),
      code: "import '../../../application/ports/in/x.js';",
      rules: [],
    },
    {
      file: client('adapters/in/cli/x.ts'),
      code: "import '../../../application/ports/out/x.js';",
      rules: [LAYERS],
    },
    {
      file: client('adapters/in/cli/x.ts'),
      code: "import '../../common/x.js';",
      rules: [],
    },
    {
      file: bridge('adapters/in/http/x.ts'),
      code: "import '../../../application/ports/out/logger.js';",
      rules: [],
    },
    // Driven adapters: their own folder and `adapters/common`, no other.
    { file: bridge('adapters/out/clock/x.ts'), code: "import './y.js';", rules: [] },
    { file: bridge('adapters/out/clock/sub/x.ts'), code: "import '../y.js';", rules: [] },
    {
      file: bridge('adapters/out/robotjs/x.ts'),
      code: "import '../../common/input/y.js';",
      rules: [],
    },
    {
      file: bridge('adapters/out/robotjs/x.ts'),
      code: "import '../input/y.js';",
      rules: [LAYERS],
    },
    {
      file: bridge('adapters/out/playwright/x.ts'),
      code: "import type { X } from '../../common/process/run-command.js';",
      rules: [],
    },
    {
      file: bridge('adapters/out/playwright/x.ts'),
      code: "import '../process/run-command.js';",
      rules: [LAYERS],
    },
    {
      file: bridge('adapters/out/playwright/x.ts'),
      code: "import '../process/child-process-runner.js';",
      rules: [LAYERS],
    },
    {
      file: bridge('adapters/out/playwright/x.ts'),
      code: "import '../process/process-tree.js';",
      rules: [LAYERS],
    },
    {
      file: bridge('adapters/out/fs-config/x.ts'),
      code: "import '../platform/y.js';",
      rules: [LAYERS],
    },
    {
      file: bridge('adapters/out/clock/x.ts'),
      code: "import '../robotjs/y.js';",
      rules: [LAYERS],
    },
    {
      file: bridge('adapters/out/input/x.ts'),
      code: "import '../robotjs/y.js';",
      rules: [LAYERS],
    },
    { file: client('adapters/out/http/x.ts'), code: "import '../clock/y.js';", rules: [LAYERS] },
    { file: bridge('composition/x.ts'), code: "import '../application/services/x.js';", rules: [] },
    { file: bridge('composition/x.ts'), code: "import '../bin/cli.js';", rules: [LAYERS] },
    { file: bridge('main.ts'), code: "import './adapters/out/clock/x.js';", rules: [] },
    {
      file: bridge('bin/cli.ts'),
      code: "import '../main.js'; import '../adapters/in/cli/x.js';",
      rules: [],
    },
    {
      file: bridge('bin/cli.ts'),
      code: "import p from '../../package.json' with { type: 'json' };",
      rules: [],
    },
    { file: bridge('bin/cli.ts'), code: "import '../application/services/x.js';", rules: [LAYERS] },
    { file: client('bin/cli.ts'), code: "import '../adapters/out/http/x.js';", rules: [LAYERS] },
    { file: client('index.ts'), code: "export * from './main.js';", rules: [] },
    {
      file: client('index.ts'),
      code: "export * from './adapters/out/http/x.js';",
      rules: [LAYERS],
    },
    { file: client('playwright.ts'), code: "import './adapters/in/playwright/x.js';", rules: [] },
    { file: client('playwright.ts'), code: "import './adapters/out/http/x.js';", rules: [LAYERS] },
    // A folder no block names belongs to no layer: even its own files are out of reach.
    { file: bridge('util/x.ts'), code: "import './y.js';", rules: [LAYERS] },
  ],
  'leaving the package by a relative path': [
    {
      file: bridge('domain/session.ts'),
      code: "import { appDir } from '../../../shared/src/platform-paths.js';",
      rules: [LAYERS],
    },
    {
      file: bridge('adapters/out/x/y.ts'),
      code: "import '../../../../../client/src/index.js';",
      rules: [LAYERS],
    },
    {
      file: client('domain/x.ts'),
      code: "import type { X } from '../../../bridge/src/main.js';",
      rules: [LAYERS],
    },
    {
      file: ui('lib/core/x.ts'),
      code: "import '../../../../bridge/src/domain/session.js';",
      rules: [LAYERS],
    },
    {
      file: 'packages/shared/src/x.ts',
      code: "import '../../bridge/src/main.js';",
      rules: [LAYERS],
    },
  ],
  'packages by name': [
    {
      file: bridge('adapters/in/x.ts'),
      code: "import '@screenreader-speech-capture/client';",
      rules: [IMPORTS],
    },
    {
      file: client('adapters/out/x.ts'),
      code: "import '@screenreader-speech-capture/bridge';",
      rules: [IMPORTS],
    },
    { file: bridge('domain/x.ts'), code: "import 'node:fs';", rules: [IMPORTS] },
    { file: bridge('domain/x.ts'), code: "import 'valibot';", rules: [IMPORTS] },
    {
      file: client('application/x.ts'),
      code: `import { checkDto } from '${SHARED}';`,
      rules: [IMPORTS],
    },
    {
      file: bridge('domain/config/validate.ts'),
      code: `import { checkDto, ConfigPatchSchema } from '${SHARED}';`,
      rules: [IMPORTS],
    },
    {
      file: bridge('domain/config/validate.ts'),
      code: `import { CONFIG_RULES } from '${SHARED}/rules';`,
      rules: [],
    },
    {
      file: bridge('adapters/out/x.ts'),
      code: `import { appDir } from '${SHARED}/platform-paths';`,
      rules: [],
    },
  ],
  'ambient I/O, time and randomness in the inner layers': [
    {
      file: bridge('domain/x.ts'),
      code: "export const f = () => import('node:fs');",
      rules: [SYNTAX],
    },
    {
      file: client('application/x.ts'),
      code: "export const f = () => import('./y.js');",
      rules: [SYNTAX],
    },
    { file: bridge('domain/x.ts'), code: 'export const u = import.meta.url;', rules: [SYNTAX] },
    { file: bridge('application/x.ts'), code: 'global.setTimeout(() => {}, 1);', rules: [GLOBALS] },
    { file: bridge('application/x.ts'), code: 'globalThis.fetch("x");', rules: [GLOBALS] },
    { file: bridge('application/x.ts'), code: 'setTimeout(() => {}, 1);', rules: [GLOBALS] },
    {
      file: client('domain/x.ts'),
      code: 'export const id = crypto.randomUUID();',
      rules: [GLOBALS],
    },
    { file: client('domain/x.ts'), code: "export const b = Buffer.from('x');", rules: [GLOBALS] },
    {
      file: client('application/x.ts'),
      code: 'export const r = Math.random();',
      rules: [PROPERTIES],
    },
    { file: bridge('domain/x.ts'), code: 'export const t = Date.now();', rules: [PROPERTIES] },
    { file: bridge('domain/x.ts'), code: 'export const t = new Date();', rules: [SYNTAX] },
    { file: bridge('domain/x.ts'), code: 'export const t = new Date(0);', rules: [] },
    // Adapters do I/O: the globals are theirs.
    { file: bridge('adapters/out/x.ts'), code: 'setTimeout(() => {}, Math.random());', rules: [] },
  ],
  shared: [
    {
      file: 'packages/shared/src/rules/limits.ts',
      code: 'export const t = Date.now();',
      rules: [PROPERTIES],
    },
    {
      file: 'packages/shared/src/rules/limits.ts',
      code: 'setTimeout(() => {}, 1);',
      rules: [GLOBALS],
    },
    {
      file: 'packages/shared/src/rules/limits.ts',
      code: 'export const p = process.env;',
      rules: [GLOBALS],
    },
    {
      file: 'packages/shared/src/rules/limits.ts',
      code: "import '../speech.js';",
      rules: [IMPORTS, LAYERS, NO_CYCLE],
    },
    { file: 'packages/shared/src/speech.ts', code: "import 'node:path';", rules: [IMPORTS] },
    {
      file: 'packages/shared/src/speech.ts',
      code: "export const m = import('node:fs');",
      rules: [SYNTAX],
    },
    {
      file: 'packages/shared/src/platform-paths.ts',
      code: "export const m = import('node:fs');",
      rules: [],
    },
    {
      file: 'packages/shared/src/speech.ts',
      code: "import './platform-paths.js';",
      rules: [IMPORTS],
    },
    {
      file: 'packages/shared/src/speech.ts',
      code: "import './config-file.js';",
      rules: [IMPORTS],
    },
    { file: client('domain/x.ts'), code: `import '${SHARED}/config-file';`, rules: [IMPORTS] },
    { file: ui('lib/core/x.ts'), code: `import '${SHARED}/config-file';`, rules: [IMPORTS] },
    { file: 'packages/shared/src/speech.ts', code: "import './rules/index.js';", rules: [] },
  ],
  'the UI layers': [
    { file: ui('lib/core/x.ts'), code: `import type { StatusDto } from '${SHARED}';`, rules: [] },
    {
      file: ui('lib/core/x.ts'),
      code: `import { CONFIG_LIMITS } from '${SHARED}/rules';`,
      rules: [],
    },
    {
      file: ui('lib/core/x.ts'),
      code: `import { CONFIG_LIMITS } from '${SHARED}';`,
      rules: [IMPORTS],
    },
    { file: ui('lib/core/x.ts'), code: "import { mount } from 'svelte';", rules: [IMPORTS] },
    { file: ui('lib/core/x.ts'), code: "import '#lib/adapters/x.js';", rules: [LAYERS] },
    { file: ui('lib/core/x.ts'), code: "import '../stores/x.svelte.js';", rules: [LAYERS] },
    { file: ui('lib/core/x.ts'), code: 'export const d = document.title;', rules: [GLOBALS] },
    { file: ui('lib/adapters/x.ts'), code: "import '#lib/stores/x.svelte.js';", rules: [LAYERS] },
    { file: ui('lib/stores/x.svelte.ts'), code: "import '#lib/adapters/x.js';", rules: [LAYERS] },
    { file: ui('lib/stores/x.svelte.ts'), code: "fetch('/x');", rules: [GLOBALS] },
    { file: ui('lib/stores/x.svelte.ts'), code: "globalThis.fetch('/x');", rules: [GLOBALS] },
    { file: ui('lib/stores/x.svelte.ts'), code: "window.fetch('/x');", rules: [GLOBALS] },
    { file: ui('lib/stores/x.svelte.ts'), code: "localStorage.getItem('x');", rules: [GLOBALS] },
    { file: ui('lib/stores/x.svelte.ts'), code: 'document.title;', rules: [GLOBALS] },
    { file: ui('lib/stores/x.svelte.ts'), code: 'setTimeout(() => Date.now(), 1);', rules: [] },
    { file: ui('lib/stores/x.svelte.ts'), code: "import 'svelte/reactivity';", rules: [] },
    { file: ui('lib/stores/x.svelte.ts'), code: "import '$app/navigation';", rules: [IMPORTS] },
    { file: ui('lib/stores/x.svelte.ts'), code: "import '@sveltejs/kit';", rules: [IMPORTS] },
    { file: ui('lib/stores/x.svelte.ts'), code: "import 'node:fs';", rules: [IMPORTS] },
    { file: ui('lib/components/x.ts'), code: "localStorage.getItem('x');", rules: [GLOBALS] },
    { file: ui('lib/components/x.ts'), code: "globalThis.fetch('/x');", rules: [GLOBALS] },
    { file: ui('lib/components/x.ts'), code: 'document.activeElement;', rules: [] },
    { file: ui('lib/components/x.ts'), code: "import '$app/paths';", rules: [] },
    { file: ui('lib/components/x.ts'), code: "import 'os';", rules: [IMPORTS] },
    {
      file: ui('lib/components/X/X.svelte'),
      code: "import '../../../routes/+page.svelte';",
      rules: [LAYERS],
    },
    { file: ui('routes/+page.svelte'), code: "import '$app/env/private';", rules: [IMPORTS] },
    { file: ui('routes/api/status/+server.ts'), code: "fetch('http://x');", rules: [GLOBALS] },
    { file: ui('lib/server/x.ts'), code: "fetch('http://x');", rules: [GLOBALS] },
    { file: ui('lib/server/x.ts'), code: "import 'node:os';", rules: [] },
    {
      file: ui('lib/components/X/X.svelte'),
      code: "import '#lib/server/bridge-api.js';",
      rules: [LAYERS],
    },
    { file: ui('routes/+page.svelte'), code: "import '#lib/stores/x.svelte.js';", rules: [] },
    { file: ui('routes/+page.svelte'), code: "import './+page.server.js';", rules: [IMPORTS] },
    { file: ui('routes/+page.server.ts'), code: "import '#lib/server/scope.js';", rules: [] },
    {
      file: ui('routes/+page.server.ts'),
      code: "import type { PageServerLoad } from './$types';",
      rules: [],
    },
    {
      file: ui('routes/api/status/+server.ts'),
      code: "import '#lib/server/bridge-api.js';",
      rules: [],
    },
    {
      file: ui('routes/api/status/+server.ts'),
      code: "import '#lib/stores/x.svelte.js';",
      rules: [LAYERS],
    },
    { file: ui('hooks.server.ts'), code: "import '#lib/server/log.js';", rules: [] },
    { file: ui('hooks.server.ts'), code: "import '#lib/components/X/X.svelte';", rules: [LAYERS] },
    { file: ui('params.ts'), code: "import '#lib/core/x.js';", rules: [LAYERS] },
    {
      file: ui('lib/composition.ts'),
      code: "import './adapters/x.js'; import './stores/x.svelte.js';",
      rules: [],
    },
    {
      file: ui('lib/components/X/X.svelte'),
      code: "import '#lib/app-context.js';",
      rules: [],
    },
    {
      file: ui('lib/components/X/X.svelte'),
      code: "import '#lib/composition.js';",
      rules: [LAYERS],
    },
    {
      file: ui('routes/+layout.svelte'),
      code: "import '#lib/composition.js';",
      rules: [],
    },
    {
      file: ui('routes/+layout.svelte'),
      code: "import '#lib/adapters/x.js';",
      rules: [LAYERS],
    },
    { file: ui('lib/app-context.ts'), code: "import '#lib/adapters/x.js';", rules: [LAYERS] },
    {
      file: ui('lib/server/x.ts'),
      code: "import '@screenreader-speech-capture/bridge';",
      rules: [IMPORTS],
    },
    { file: ui('newfolder/x.ts'), code: "import '#lib/core/x.js';", rules: [LAYERS] },
  ],
  'private members (ECMAScript #private only)': [
    { file: bridge('adapters/in/tcp/x.ts'), code: 'class A { private x = 1; }', rules: [SYNTAX] },
    { file: bridge('adapters/in/tcp/x.ts'), code: 'class A { private m() {} }', rules: [SYNTAX] },
    {
      file: bridge('adapters/in/tcp/x.ts'),
      code: 'class A { private get g() { return 1; } }',
      rules: [SYNTAX],
    },
    { file: bridge('adapters/in/tcp/x.ts'), code: 'class A { protected x = 1; }', rules: [SYNTAX] },
    {
      file: bridge('adapters/in/tcp/x.ts'),
      code: 'class A { constructor(private readonly d: number) {} }',
      rules: [SYNTAX],
    },
    {
      file: client('application/services/x.ts'),
      code: 'class A { constructor(protected d: number) {} }',
      rules: [SYNTAX],
    },
    // The inner layers set the rule too: their selectors and these both apply.
    { file: bridge('domain/x.ts'), code: 'class A { private x = 1; }', rules: [SYNTAX] },
    { file: 'packages/bridge/test/fakes.ts', code: 'class A { private x = 1; }', rules: [SYNTAX] },
    { file: bridge('domain/x.test.ts'), code: 'class A { private x = 1; }', rules: [SYNTAX] },
    { file: ui('lib/adapters/x.ts'), code: 'class A { private x = 1; }', rules: [SYNTAX] },
    { file: 'tools/fake-speech/src/x.ts', code: 'class A { private x = 1; }', rules: [SYNTAX] },
    {
      file: bridge('domain/x.ts'),
      code: 'class A { #x = 1; #m() { return this.#x; } }',
      rules: [],
    },
    {
      file: bridge('adapters/in/tcp/x.ts'),
      code: 'class A { constructor(readonly d: number) {} }',
      rules: [],
    },
    { file: bridge('adapters/in/tcp/x.ts'), code: 'class A { public x = 1; }', rules: [] },
  ],
  'checked config (only domain/config asserts a Config or CheckedConfigPatch)': [
    ...[
      'application/services/x.ts',
      'application/support/x.ts',
      'domain/x.ts',
      'adapters/in/http/x.ts',
      'composition/x.ts',
      'main.ts',
    ].flatMap((file) => [
      { file: bridge(file), code: 'export const p = {} as CheckedConfigPatch;', rules: [SYNTAX] },
      { file: bridge(file), code: 'export const p = <CheckedConfigPatch>{};', rules: [SYNTAX] },
      { file: bridge(file), code: 'export const c = {} as Config;', rules: [SYNTAX] },
    ]),
    {
      file: bridge('adapters/out/x.ts'),
      code: 'export const c = {} as config.Config;',
      rules: [SYNTAX],
    },
    { file: bridge('domain/config/x.ts'), code: 'export const c = {} as Config;', rules: [] },
    // Only the checked types: other names that end in Config are free.
    {
      file: bridge('application/x.ts'),
      code: 'export const c = {} as ConfigSettings | ClientConfig;',
      rules: [],
    },
    {
      file: bridge('application/x.ts'),
      code: 'export const p = {} as config.CheckedConfigPatch;',
      rules: [SYNTAX],
    },
    {
      file: bridge('domain/config/x.ts'),
      code: 'export const p = {} as CheckedConfigPatch;',
      rules: [],
    },
    {
      file: bridge('domain/x.test.ts'),
      code: 'export const p = {} as CheckedConfigPatch;',
      rules: [],
    },
    { file: bridge('application/x.ts'), code: 'export const p = {} as ConfigPatch;', rules: [] },
    ...[
      'export const c = {} as Config | undefined;',
      'export const c = <CheckedConfigPatch | null>{};',
      'export const c = {} as A & config.Config;',
    ].map((code) => ({ file: bridge('adapters/in/http/x.ts'), code, rules: [SYNTAX] })),
    // The blocks that add the rule keep each layer's own selectors.
    { file: bridge('application/x.ts'), code: 'export const d = new Date();', rules: [SYNTAX] },
    { file: bridge('domain/x.ts'), code: 'export const m = import.meta.url;', rules: [SYNTAX] },
    { file: bridge('domain/config/x.ts'), code: 'export const d = new Date();', rules: [SYNTAX] },
    { file: bridge('composition/x.ts'), code: 'class A { private x = 1; }', rules: [SYNTAX] },
    { file: bridge('composition/x.ts'), code: 'export const d = new Date();', rules: [] },
    // The other inner layers keep their selectors, and casts stay free outside the bridge.
    { file: client('domain/x.ts'), code: 'export const d = new Date();', rules: [SYNTAX] },
    { file: client('application/x.ts'), code: 'export const c = {} as Config;', rules: [] },
    { file: 'packages/shared/src/rules/x.ts', code: 'export const d = Date();', rules: [SYNTAX] },
    { file: ui('lib/core/x.ts'), code: 'export const m = import.meta.url;', rules: [SYNTAX] },
    { file: ui('lib/adapters/x.ts'), code: 'export const d = new Date();', rules: [] },
    { file: ui('lib/adapters/x.ts'), code: 'class A { private x = 1; }', rules: [SYNTAX] },
  ],
  "the bridge's composition root only wires": [
    ...['composition/x.ts', 'main.ts'].flatMap((file) => [
      { file: bridge(file), code: "export const m = import('koffi');", rules: [SYNTAX] },
      { file: bridge(file), code: 'export const p = process.platform;', rules: [GLOBALS] },
      { file: bridge(file), code: 'export const p = globalThis.process;', rules: [GLOBALS] },
      { file: bridge(file), code: 'export const p = global.process;', rules: [GLOBALS] },
      { file: bridge(file), code: "import 'node:process';", rules: [IMPORTS] },
      { file: bridge(file), code: "import 'process';", rules: [IMPORTS] },
    ]),
    // To find the shipped UI next to the bundle.
    { file: bridge('composition/x.ts'), code: 'export const u = import.meta.url;', rules: [] },
    { file: bridge('composition/x.ts'), code: "import 'node:os';", rules: [IMPORTS] },
    { file: bridge('composition/x.ts'), code: "import 'os';", rules: [IMPORTS] },
    { file: bridge('composition/x.test.ts'), code: 'export const p = process.pid;', rules: [] },
    { file: bridge('adapters/out/x.ts'), code: 'export const p = process.platform;', rules: [] },
    { file: bridge('adapters/out/x.ts'), code: "export const m = import('koffi');", rules: [] },
  ],
  "the bridge's driving adapters use the out-ports clock, logger and listener only": [
    ...['clock', 'logger', 'listener'].map((port) => ({
      file: bridge('adapters/in/http/x.ts'),
      code: `import '../../../application/ports/out/${port}.js';`,
      rules: [],
    })),
    ...['config-store', 'input-injector'].map((port) => ({
      file: bridge('adapters/in/http/x.ts'),
      code: `import '../../../application/ports/out/${port}.js';`,
      rules: [LAYERS],
    })),
  ],
  // `require` is no way around the layers.
  'require()': [
    {
      file: bridge('adapters/out/x/y.ts'),
      code: "require('../../../application/services/x.js');",
      rules: [LAYERS],
    },
    { file: bridge('adapters/out/x/y.ts'), code: "require('./z.js');", rules: [] },
  ],
  // Each case imports a real file that already imports the linted one (value imports).
  'import cycles': [
    { file: bridge('domain/session.ts'), code: "import './speech-log.js';", rules: [NO_CYCLE] },
    {
      file: client('domain/errors.ts'),
      code: "import { x } from './native-input.js';",
      rules: [NO_CYCLE],
    },
    {
      file: client('domain/errors.ts'),
      code: "import type { X } from './native-input.js';",
      rules: [],
    },
    {
      file: 'packages/shared/src/rules/error-text.ts',
      code: "export * from './index.js';",
      rules: [NO_CYCLE],
    },
    { file: ui('lib/core/config.ts'), code: "import './settings.js';", rules: [NO_CYCLE] },
    { file: bridge('domain/session.test.ts'), code: "import './speech-log.js';", rules: [] },
  ],
  e2e: [
    { file: 'e2e/api/x.ts', code: "import '../../packages/bridge/src/main.js';", rules: [IMPORTS] },
    { file: 'e2e/api/x.ts', code: "import '@screenreader-speech-capture/client';", rules: [] },
  ],
};

let eslint: ESLint;

beforeAll(async () => {
  eslint = new ESLint({
    cwd: root,
    // Only the architecture rules, and no type information: they need none, and it keeps the test fast.
    ruleFilter: ({ ruleId }) => RULES.has(ruleId),
    overrideConfig: { languageOptions: { parserOptions: { projectService: false } } },
  });
  // The first lint of each kind loads the config and the parsers: not one case's time limit.
  await eslint.lintText('', { filePath: path.join(root, 'packages/bridge/src/main.ts') });
  await eslint.lintText('', { filePath: path.join(root, 'packages/ui/src/routes/+page.svelte') });
}, 60_000);

// A later block's `no-restricted-syntax` replaces an earlier one's, so a second block that sets it
// for some folders would silently drop the selectors the others give them.
describe('no-restricted-syntax', () => {
  it('is set only by the syntax blocks', async () => {
    const url = pathToFileURL(path.join(root, 'eslint.config.js')).href;
    const { default: config } = (await import(url)) as {
      default: { name?: string; rules?: Record<string, unknown> }[];
    };
    const setters = config
      .filter(({ rules }) => rules?.[SYNTAX] !== undefined)
      .map(({ name }) => name);
    expect(setters).toEqual([
      'syntax/all',
      'syntax/inner-layers',
      'syntax/shared-browser',
      'syntax/bridge-core',
      'syntax/bridge-outer',
      'syntax/bridge-composition',
    ]);
  });
});

// A later block's `no-restricted-imports` replaces an earlier one's too, so every block restates
// the packages a file may not import by name. A lint case can't show that a block dropped them:
// in domain and application the inner-layer pattern reports such an import anyway. So this reads
// the config ESLint resolves for a file of every layer.
describe('the packages a file may not import by name', () => {
  const hexagonFiles = [
    'domain/x.ts',
    'domain/config/x.ts',
    'application/services/x.ts',
    'application/ports/in/x.ts',
    'application/contracts/x.ts',
    'application/support/x.ts',
    'adapters/in/http/x.ts',
    'adapters/out/process/x.ts',
    'adapters/common/net/x.ts',
    'composition/x.ts',
    'main.ts',
    'bin/cli.ts',
    'unknown-folder/x.ts',
  ];
  const forbidden: [string, string[]][] = [
    ...hexagonFiles.map((file): [string, string[]] => [bridge(file), ['client', 'ui']]),
    ...[...hexagonFiles, 'index.ts', 'playwright.ts'].map((file): [string, string[]] => [
      client(file),
      ['bridge'],
    ]),
    ...[
      'lib/core/x.ts',
      'lib/adapters/x.ts',
      'lib/stores/x.ts',
      'lib/composition.ts',
      'lib/app-context.ts',
      'lib/components/X/X.svelte',
      'routes/+page.svelte',
      'routes/+layout.svelte',
      'routes/x/+page.server.ts',
      'lib/server/x.ts',
      'hooks.server.ts',
      'app.d.ts',
      'params.ts',
      'unknown-folder/x.ts',
      'test/x.ts',
    ].map((file): [string, string[]] => [ui(file), ['bridge', 'client']]),
  ];

  it.each(forbidden)('%s: %j', async (file, packages) => {
    const config = await eslint.calculateConfigForFile(path.join(root, file));
    const options = config?.rules?.[IMPORTS]?.[1] as
      { patterns?: { group?: string[] }[] } | undefined;
    const groups = (options?.patterns ?? []).flatMap(({ group }) => group ?? []);
    for (const name of packages) {
      expect(groups).toContain(`@screenreader-speech-capture/${name}`);
    }
  });
});

describe.each(Object.entries(cases))('%s', (_, table) => {
  it.each(table)('$file: $code', async ({ file, code, rules }) => {
    // A component's imports are in its script.
    const text = file.endsWith('.svelte') ? `<script lang="ts">\n${code}\n</script>\n` : code;
    const [result] = await eslint.lintText(text, { filePath: path.join(root, file) });
    const reported = result?.messages.map(({ ruleId, message }) => ({ ruleId, message })) ?? [];
    expect(reported.filter(({ ruleId }) => ruleId === null)).toEqual([]);
    expect([...new Set(reported.map(({ ruleId }) => ruleId))].sort()).toEqual([...rules].sort());
  });
});
