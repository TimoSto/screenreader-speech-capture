// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import svelteParser from 'svelte-eslint-parser';
import tseslint from 'typescript-eslint';
import { builtinModules } from 'node:module';
import architecturePlugin from './tools/architecture/src/layers-rule.js';

// The architecture rules (see docs/implementation/architecture.md, dependency rule).

const SHARED = '@screenreader-speech-capture/shared';

/**
 * Inner layers (domain, application) may import only relative files and one entry of shared: no
 * Node built-ins (with or without the `node:` prefix), no npm package, no `platform-paths`. They
 * get the contract's rules, not its wire format.
 */
const innerLayerImports = {
  regex: `^(?!\\.{1,2}/|${SHARED}/rules$)`,
  message:
    'The domain and application layers do no I/O and use no packages except shared/rules (not the DTOs and schemas). Put this in an adapter.',
};
/** `shared/rules` is what the bridge's core imports, so it brings nothing else along. */
const onlyOtherRules = {
  regex: '^(?!\\./)',
  message: 'shared/rules has no dependencies: import only files of this folder.',
};
/** Shared stays browser-safe (the UI imports it): no Node built-ins, with or without `node:`. */
const builtins = {
  group: ['node:*', ...builtinModules.flatMap((name) => [name, `${name}/*`])],
  message:
    'shared is browser-safe. Node-only code belongs in platform-paths, config-file or openapi.',
};
const nodeOnlySharedFiles = {
  regex: '(^|/)(platform-paths|config-file|openapi)(/|\\.js$|$)',
  message:
    'platform-paths, config-file and openapi are Node-only. Keep them out of the browser-safe files.',
};
/** The bridge and the client are separate packages that only meet through shared (the HTTP API). */
const otherPackage = {
  bridge: {
    group: [
      '@screenreader-speech-capture/client',
      '@screenreader-speech-capture/client/*',
      '@screenreader-speech-capture/ui',
    ],
    message:
      'The bridge must not import the client or the UI. They share only the contract in shared (the bridge mounts the UI build at run time).',
  },
  client: {
    group: ['@screenreader-speech-capture/bridge', '@screenreader-speech-capture/bridge/*'],
    message: 'The client must not import the bridge. They share only the contract in shared.',
  },
};

/**
 * Private members are ECMAScript `#private` everywhere: TypeScript `private` (and `protected`) only
 * holds at compile time, and two styles read as two authors
 * (docs/implementation/decisions.md#private-members-are-ecmascript-private).
 */
const privateMembers = [
  {
    selector:
      ':matches(PropertyDefinition, MethodDefinition, AccessorProperty, TSAbstractPropertyDefinition, TSAbstractMethodDefinition)[accessibility=/^(private|protected)$/]',
    message: 'Use an ECMAScript #private member instead of TypeScript private / protected.',
  },
  {
    selector: 'TSParameterProperty[accessibility=/^(private|protected)$/]',
    message:
      'Use an ECMAScript #private member: declare a #field and assign it in the constructor.',
  },
];

/**
 * I/O and time the inner layers must not use directly: they get them through ports (the `Clock`
 * port for time and timers), so tests can replace them.
 */
/** @type {Record<string, [string, ...unknown[]]>} */
const innerLayerGlobals = {
  'no-restricted-globals': [
    'error',
    ...[
      'setTimeout',
      'setInterval',
      'setImmediate',
      'clearTimeout',
      'clearInterval',
      'clearImmediate',
    ].map((name) => ({
      name,
      message: 'Use the Clock port (sleep) instead of the timer globals.',
    })),
    ...[
      'process',
      'fetch',
      'performance',
      'console',
      'navigator',
      'crypto',
      'WebSocket',
      'require',
      'Buffer',
      '__dirname',
      '__filename',
    ].map((name) => ({
      name,
      message: 'The domain and application layers do no I/O. Put this behind a port.',
    })),
    ...['globalThis', 'global'].map((name) => ({
      name,
      message: `${name} reaches the banned globals (timers, process, fetch, ...) by the back door.`,
    })),
  ],
  'no-restricted-properties': [
    'error',
    { object: 'Date', property: 'now', message: 'Use the Clock port (now) for the current time.' },
    {
      object: 'AbortSignal',
      property: 'timeout',
      message: 'Use the Clock port (sleep) for deadlines.',
    },
    {
      object: 'Math',
      property: 'random',
      message: 'Randomness is ambient like time: let the composition root pass it in.',
    },
  ],
};
const dynamicImport = {
  selector: 'ImportExpression',
  message:
    'import() loads code at run time, past the import rules. Import statically or load it in an adapter.',
};
/**
 * The syntax the inner layers must not use: loading code at run time, the file on disk, the
 * current time. Set through `syntaxBlocks`, like every `no-restricted-syntax`.
 */
const innerLayerSyntax = [
  dynamicImport,
  {
    selector: "MetaProperty[meta.name='import']",
    message: 'import.meta is about the module file on disk. Put this in an adapter.',
  },
  {
    selector: "NewExpression[callee.name='Date'][arguments.length=0]",
    message: 'Use the Clock port (now) for the current time.',
  },
  {
    selector: "CallExpression[callee.name='Date']",
    message: 'Use the Clock port (now) for the current time.',
  },
];
/**
 * `Config` and `CheckedConfigPatch` say their settings were checked against the rules. A cast to
 * one outside the domain's config makes that true by assertion: settings from outside could reach
 * a `Config` unchecked (docs/implementation/decisions.md#the-config-rules-are-one-table-read-twice).
 * The rule goes by the name, so it catches a slip, not an alias (`as C`) or `ReturnType<…>`.
 */
const cast = ':matches(TSAsExpression, TSTypeAssertion)';
const checkedType =
  'TSTypeReference:matches([typeName.name=/^(Config|CheckedConfigPatch)$/], [typeName.right.name=/^(Config|CheckedConfigPatch)$/])';
const castToCheckedConfig = {
  // Alone, or as a member of a union or intersection (`as Config | undefined`).
  selector: `${cast} > ${checkedType}.typeAnnotation, ${cast} > :matches(TSUnionType, TSIntersectionType).typeAnnotation > ${checkedType}`,
  message:
    'Only domain/config may assert a Config or CheckedConfigPatch. Get one from mergeConfig, validatePatch or settingsOf.',
};
const compositionDynamicImport = {
  selector: dynamicImport.selector,
  message:
    'The composition root loads nothing at run time: load an optional module in its adapter (adapters/common/optional).',
};
const decideInAnAdapter =
  'The composition root does not look at the process or the machine: read it in an adapter (the machine in adapters/out/platform, the console in adapters/out/terminal).';
/** `process`, by name and through the objects that hold it. */
/** @type {Record<string, [string, ...unknown[]]>} */
const compositionGlobals = {
  'no-restricted-globals': [
    'error',
    ...['process', 'globalThis', 'global'].map((name) => ({ name, message: decideInAnAdapter })),
  ],
};
const processModule = { regex: '^(node:)?process$', message: decideInAnAdapter };
/** What `os` tells is about the machine too. */
const osModule = { regex: '^(node:)?os$', message: decideInAnAdapter };
/** Browser-safe code: no Node-only globals. */
/** @type {Record<string, [string, ...unknown[]]>} */
const sharedGlobals = {
  'no-restricted-globals': [
    'error',
    ...['process', 'Buffer', '__dirname', '__filename'].map((name) => ({
      name,
      message:
        'shared is browser-safe. Node-only code belongs in platform-paths, config-file or openapi.',
    })),
  ],
};

/**
 * A later block's `no-restricted-imports` replaces an earlier one, so every block lists all its
 * patterns, including the other-package rule. That is why there is one block per package
 * (`architecture.test.ts` checks that a file of every layer still gets that rule).
 * @param {string} layer
 * @param {object[]} patterns
 * @param {Record<string, unknown>} [extra]
 * @returns {import('eslint').Linter.Config[]}
 */
const perPackage = (layer, patterns, extra = {}) =>
  /** @type {const} */ (['bridge', 'client']).map((pkg) => ({
    files: [`packages/${pkg}/src/${layer}/**/*.${TS}`],
    // Tests may wire real (in-memory) adapters; the rules are about production code.
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [...patterns, otherPackage[pkg]] }],
      ...extra,
    },
  }));

/** Every TypeScript source extension, so a `.mts` file is no way around the rules. */
const TS = '{ts,mts,cts}';

/**
 * The layers as an allowlist: `architecture/layers` (tools/architecture/src/layers-rule.js)
 * resolves every relative and `#lib` import and lets a file import only the folders listed for its
 * layer (paths relative to the package folder). A later block replaces an earlier one, so the
 * catch-all block comes first: a file in a folder no block names may import none of its package's
 * files until it is given a layer.
 * @param {string[]} files
 * @param {string[]} allow
 * @param {string} message
 * @param {{ ownFolderIn?: string }} [options] further options of the rule
 * @returns {import('eslint').Linter.Config}
 */
const layer = (files, allow, message, options = {}) => ({
  files,
  ignores: ['**/*.test.ts'],
  rules: { 'architecture/layers': ['error', { allow, message, ...options }] },
});
/**
 * @param {string} folder a folder (or file) under src/ of bridge and client
 * @param {string[]} allow folders (or files) under src/
 * @param {string} message
 * @param {{ ownFolderIn?: string }} [options]
 */
const hexagonLayer = (folder, allow, message, options) =>
  layer(
    ['bridge', 'client'].map((pkg) => `packages/${pkg}/src/${folder}`),
    allow.map((entry) => `src/${entry}`),
    message,
    options,
  );

/**
 * What the HTTP server shows the driving adapters it hosts on its port (the bridge's proxy and web
 * UI): the only files of another driving adapter one may import. They depend on the host, never the
 * reverse (docs/implementation/decisions.md#the-http-server-hosts-the-proxy-and-the-web-ui).
 */
const sharedDrivingAdapters = ['pass-through.ts', 'ui-handler.ts'].map(
  (file) => `adapters/in/http/${file}`,
);

/** The hexagons of bridge and client: domain ← application ← adapters ← composition root. */
const hexagonLayers = [
  hexagonLayer(
    `**/*.${TS}`,
    [],
    'This file is in no layer. Put it in domain, application or adapters, or add its folder to the layers in eslint.config.js.',
  ),
  hexagonLayer(
    `domain/**/*.${TS}`,
    ['domain'],
    'The domain imports nothing from the outer layers.',
  ),
  hexagonLayer(
    `application/**/*.${TS}`,
    ['domain', 'application'],
    'The application imports only the domain and itself, never adapters or the composition root.',
  ),
  ...['in', 'out'].map((side) =>
    hexagonLayer(
      `application/ports/${side}/**/*.${TS}`,
      ['domain', `application/ports/${side}`],
      'Ports are the boundary of the application. They must not import the services, their helpers or the contracts between them (application/contracts), and in-ports and out-ports do not import each other: a type both need lives in the domain.',
    ),
  ),
  hexagonLayer(
    `adapters/in/**/*.${TS}`,
    [
      'domain',
      'application/ports/in',
      // The only out-ports a driving adapter needs (listener: the servers implement it): with any
      // other it could skip the services.
      'application/ports/out/listener.ts',
      'application/ports/out/clock.ts',
      'application/ports/out/logger.ts',
      'adapters/common',
      ...sharedDrivingAdapters,
    ],
    "Driving adapters talk to the application through its in-ports (of the out-ports they use clock and logger and implement listener; not services, not the contracts between services) and never import driven adapters. Of the other driving adapters they import only the HTTP server's interfaces for what it hosts (sharedDrivingAdapters). Wire the rest in the composition root.",
    { ownFolderIn: 'src/adapters/in' },
  ),
  // The client's driving adapters call use cases only: no driven port at all.
  layer(
    [`packages/client/src/adapters/in/**/*.${TS}`],
    ['src/domain', 'src/application/ports/in', 'src/adapters/common'],
    "The client's driving adapters talk to the application through its in-ports only (not out-ports, not services) and never import driven adapters. Wire the rest in main.ts.",
    { ownFolderIn: 'src/adapters/in' },
  ),
  hexagonLayer(
    `adapters/out/**/*.${TS}`,
    ['domain', 'application/ports/out', 'adapters/common'],
    'Driven adapters implement out-ports (never in-ports: a type both need lives in the domain); they import no services, no contracts between services, and no other adapter. What two of them share goes to adapters/common, and the composition root hands one to another.',
    { ownFolderIn: 'src/adapters/out' },
  ),
  hexagonLayer(
    `adapters/common/**/*.${TS}`,
    [
      'domain',
      'application/ports/out/listener.ts',
      'application/ports/out/logger.ts',
      'adapters/common',
    ],
    'Helpers both kinds of adapter use (listen, reachable URLs) import no adapter, no in-port and, of the out-ports, only listener and logger.',
  ),
  hexagonLayer(
    `{main,composition/**/*}.${TS}`,
    ['domain', 'application', 'adapters', 'composition', 'main.ts'],
    'The composition root wires the layers; only the entry points import it.',
  ),
  layer(
    [`packages/{bridge,client}/src/bin/**/*.${TS}`],
    ['src/bin', 'src/main.ts', 'src/adapters/in', 'src/domain', 'package.json'],
    'An entry point wires its driving adapter to what main.ts (the composition root) exports.',
  ),
  layer(
    ['packages/client/src/playwright.ts'],
    ['src/main.ts', 'src/adapters/in', 'src/application/ports', 'src/domain'],
    'An entry point wires its driving adapter to what main.ts (the composition root) exports.',
  ),
  layer(
    ['packages/client/src/index.ts'],
    ['src/main.ts', 'src/application/ports', 'src/domain'],
    'The public API goes index.ts → main.ts → adapters, so main.ts stays the one composition root.',
  ),
];

const sharedLayers = [
  layer([`packages/shared/src/**/*.${TS}`], ['src'], 'shared imports only its own files.'),
  layer(
    [`packages/shared/src/rules/**/*.${TS}`],
    ['src/rules'],
    'shared/rules has no dependencies: import only files of this folder.',
  ),
];

// The web UI (packages/ui): a BFF plus a hexagon-lite client layout
// (docs/implementation/architecture.md#the-web-ui-a-sveltekit-bff).
const uiBase = [
  {
    group: [
      '@screenreader-speech-capture/bridge',
      '@screenreader-speech-capture/bridge/*',
      '@screenreader-speech-capture/client',
      '@screenreader-speech-capture/client/*',
    ],
    message: 'The UI talks to the bridge over HTTP. It shares only the contract in shared.',
  },
  {
    group: [`${SHARED}/platform-paths`, `${SHARED}/config-file`],
    message:
      'platform-paths and config-file are Node-only; the browser part of the UI must not import them.',
  },
];
const uiCoreImports = [
  {
    // Relative and `#lib` imports are the layers' business (`architecture/layers`).
    regex: `^(?!\\.{1,2}/|#|${SHARED}(/rules)?$)`,
    message: 'lib/core is the UI model and its ports: no framework, no packages except shared.',
  },
  {
    regex: `^${SHARED}$`,
    allowTypeImports: true,
    message:
      'lib/core takes the DTO types from shared and its values (limits, patterns, vocabulary) from shared/rules, like the cores of bridge and client.',
  },
];
// SvelteKit names files, not just folders: `+page.server.js` sits next to `+page.svelte`.
const uiServerFiles = {
  group: ['**/*.server.js', '**/*.server'],
  message:
    'Server code runs on the server only. Browser code reaches them through an adapter (lib/adapters).',
};
/** Modules that exist on the server only. */
const uiServerModules = {
  ...builtins,
  group: [...builtins.group, '$app/server', '$app/env/private', '$env/*/private'],
  message: 'This runs in the browser too. Read it in a load or a route, through lib/server.',
};
/** Stores get what they need injected, navigation included (`createMonitor`). */
const uiStoreKit = {
  group: ['@sveltejs/*', '$app/*', '$env/*'],
  message:
    'Stores know Svelte, not SvelteKit: the page or lib/composition.ts passes in what they need.',
};
const uiSvelteKit = {
  group: ['svelte', 'svelte/*', '@sveltejs/*', '$app/*', '$env/*'],
  message: 'lib/core is framework-free so it can be tested without Svelte or SvelteKit.',
};

/** Ambient I/O the browser side must reach only through an adapter (components: through a store). */
const uiIoGlobals = ['fetch', 'EventSource', 'WebSocket', 'XMLHttpRequest'].map((name) => ({
  name,
  message: 'Components and stores do no I/O. Call a port; its adapter (lib/adapters) does the I/O.',
}));
/** Browser state and I/O that an adapter hides behind a port, and the ways around the list above. */
const uiStorageGlobals = [
  ...['localStorage', 'sessionStorage', 'indexedDB', 'caches', 'navigator'].map((name) => ({
    name,
    message: 'Components and stores do no I/O. Put this in an adapter behind a port of lib/core.',
  })),
  ...['window', 'self', 'globalThis', 'global', 'process'].map((name) => ({
    name,
    message: `${name} reaches the banned globals (fetch, localStorage, ...) by the back door.`,
  })),
];
/**
 * Components and pages: they may touch the `document` they render.
 * @type {Record<string, [string, ...unknown[]]>}
 */
const uiNoIo = { 'no-restricted-globals': ['error', ...uiIoGlobals, ...uiStorageGlobals] };
/**
 * Stores also run while the server renders, so they know no page at all. Timers and `Date` are fine:
 * fake timers cover them in tests.
 * @type {Record<string, [string, ...unknown[]]>}
 */
const uiStoreGlobals = {
  'no-restricted-globals': [
    'error',
    ...uiIoGlobals,
    ...uiStorageGlobals,
    ...['document', 'location'].map((name) => ({
      name,
      message: 'Stores know no page. Put this in an adapter or a component.',
    })),
  ],
};
/**
 * The BFF reaches the bridge through `locals.bridge` alone, which checks every answer.
 * @type {Record<string, [string, ...unknown[]]>}
 */
const uiServerGlobals = {
  'no-restricted-globals': [
    'error',
    {
      name: 'fetch',
      message: 'The BFF talks to the bridge through locals.bridge (lib/server/bridge-api.ts) only.',
    },
  ],
};
const uiBrowserGlobals = [
  ...uiIoGlobals,
  ...[
    'window',
    'document',
    'navigator',
    'location',
    'localStorage',
    'sessionStorage',
    'indexedDB',
    'caches',
    'matchMedia',
    'requestAnimationFrame',
  ].map((name) => ({
    name,
    message: 'lib/core is pure: browser APIs belong in an adapter behind a port.',
  })),
];
/** @type {Record<string, [string, ...unknown[]]>} */
const uiCoreGlobals = {
  ...innerLayerGlobals,
  'no-restricted-globals': [
    'error',
    // A name listed twice would be reported twice.
    ...innerLayerGlobals['no-restricted-globals']
      .slice(1)
      .filter(
        (entry) =>
          !uiBrowserGlobals.some(
            ({ name }) => name === /** @type {{ name: string }} */ (entry).name,
          ),
      ),
    ...uiBrowserGlobals,
  ],
};

/**
 * One block per UI layer: the folders it may import (`architecture/layers`) and the packages and
 * file kinds it may not (`no-restricted-imports`, which a later block replaces, so every block
 * states `uiBase` plus its own patterns; `architecture.test.ts` checks every layer keeps it).
 * @param {string[]} files
 * @param {string[]} allow folders (or files) under packages/ui/src/
 * @param {string} message
 * @param {object[]} [patterns]
 * @param {Record<string, unknown>} [extra]
 * @returns {import('eslint').Linter.Config}
 */
const uiLayer = (files, allow, message, patterns = [], extra = {}) => ({
  files: files.map((file) => `packages/ui/src/${file}`),
  ignores: ['**/*.test.ts'],
  rules: {
    'architecture/layers': [
      'error',
      // `./$types` is SvelteKit's generated route types, not a file of a layer.
      { allow: allow.map((entry) => `src/${entry}`), message, ignore: '^\\./\\$types$' },
    ],
    'no-restricted-imports': ['error', { patterns: [...uiBase, ...patterns] }],
    ...extra,
  },
});

const UI_SRC = `{${TS.slice(1, -1)},svelte}`;
/** @type {import('eslint').Linter.Config[]} */
const uiLayers = [
  uiLayer(
    [`**/*.${UI_SRC}`],
    [],
    'This file is in no layer. Put it in a lib/ folder or routes/, or add its folder to the UI layers in eslint.config.js.',
  ),
  // SvelteKit's own files at the top: app types, env and param matchers, the server hook.
  uiLayer(['app.d.ts'], ['lib/server'], 'app.d.ts declares the types of the server locals.'),
  uiLayer(
    [`{env,params}.${TS}`],
    [],
    'env.ts and params.ts are read by SvelteKit before the app; they import nothing of it.',
  ),
  uiLayer(
    [`lib/core/**/*.${TS}`],
    ['lib/core'],
    'lib/core is the UI model and its ports: it imports only itself.',
    [...uiCoreImports, uiSvelteKit],
    uiCoreGlobals,
  ),
  uiLayer(
    [`lib/adapters/**/*.${TS}`],
    ['lib/core', 'lib/adapters'],
    'Adapters implement the ports of lib/core; they do not know the stores, components or the BFF.',
  ),
  uiLayer(
    [`lib/stores/**/*.${TS}`],
    ['lib/core', 'lib/stores'],
    'Stores sit on the ports of lib/core; only lib/composition.ts knows the adapters.',
    [uiServerFiles, uiServerModules, uiStoreKit],
    uiStoreGlobals,
  ),
  uiLayer(
    [`lib/composition.${TS}`],
    ['lib/core', 'lib/adapters', 'lib/stores', 'lib/app-context.ts'],
    'lib/composition.ts wires adapters into stores.',
  ),
  uiLayer(
    [`lib/app-context.${TS}`],
    ['lib/core', 'lib/stores'],
    'lib/app-context.ts is what components read: it must not pull in the adapters.',
    [uiServerFiles, uiServerModules, uiStoreKit],
    uiStoreGlobals,
  ),
  uiLayer(
    [`lib/components/**/*.${UI_SRC}`],
    ['lib/core', 'lib/stores', 'lib/components', 'lib/app-context.ts', 'lib/assets', 'lib/styles'],
    'Components use stores and each other; pages, adapters and the BFF (lib/server) are out of reach.',
    [uiServerFiles, uiServerModules],
    uiNoIo,
  ),
  uiLayer(
    ['routes/**/*.svelte', `routes/**/+{page,layout}.${TS}`],
    [
      'lib/core',
      'lib/stores',
      'lib/components',
      'lib/app-context.ts',
      'lib/assets',
      'lib/styles',
      'routes',
    ],
    'Pages use stores and components; adapters and the BFF (lib/server) are out of reach.',
    [uiServerFiles, uiServerModules],
    uiNoIo,
  ),
  // The root layout creates the stores, so it alone reaches the composition.
  uiLayer(
    ['routes/+layout.svelte'],
    ['lib/core', 'lib/stores', 'lib/components', 'lib/composition.ts', 'lib/assets', 'lib/styles'],
    'The root layout provides the stores; adapters and the BFF are out of reach.',
    [uiServerFiles, uiServerModules],
    uiNoIo,
  ),
  uiLayer(
    [
      `lib/server/**/*.${TS}`,
      `routes/**/*.server.${TS}`,
      `routes/**/+server.${TS}`,
      `hooks.server.${TS}`,
    ],
    ['lib/server', 'lib/core'],
    'The BFF (server code) does not import the browser-side layers.',
    [],
    uiServerGlobals,
  ),
  // Test helpers (not *.test.ts) set up any layer.
  uiLayer([`test/**/*.${TS}`], ['lib', 'test'], 'Test helpers import only the app and each other.'),
];

/** The e2e tests know the bridge and the UI only from outside: their built artifacts. */
const e2eImports = {
  regex: '(^|/)packages/|^@screenreader-speech-capture/(bridge|ui)(/|$)',
  message:
    'The e2e tests are black box: import shared or the client by package name, never package sources.',
};

/**
 * `no-restricted-syntax` for every part of the code. A later block's list replaces an earlier
 * one instead of adding to it, so only these blocks set the rule (`architecture.test.ts` checks
 * that): `syntax/all` first, then blocks whose files don't overlap, each with every selector its
 * files need. A new selector for some folders is a new block here, carved out of the others.
 * @param {string} name
 * @param {string[]} files
 * @param {string[]} ignores
 * @param {object[]} selectors besides `privateMembers`, which hold everywhere
 * @returns {import('eslint').Linter.Config}
 */
const syntaxBlock = (name, files, ignores, selectors) => ({
  name: `syntax/${name}`,
  files,
  // Tests may do what production code may not (fakes, casts); only `privateMembers` holds there.
  ignores: ['**/*.test.ts', ...ignores],
  rules: { 'no-restricted-syntax': ['error', ...privateMembers, ...selectors] },
});

/**
 * The bridge's composition root only wires: what depends on the machine or the process is decided
 * in an adapter, where it has tests.
 */
const compositionRoot = [
  `packages/bridge/src/composition/**/*.${TS}`,
  'packages/bridge/src/main.ts',
];
/** @type {import('eslint').Linter.Config[]} */
const syntaxBlocks = [
  { name: 'syntax/all', rules: { 'no-restricted-syntax': ['error', ...privateMembers] } },
  syntaxBlock(
    'inner-layers',
    [
      `packages/client/src/{domain,application}/**/*.${TS}`,
      `packages/bridge/src/domain/config/**/*.${TS}`,
      `packages/shared/src/rules/**/*.${TS}`,
      `packages/ui/src/lib/core/**/*.${TS}`,
    ],
    [],
    innerLayerSyntax,
  ),
  // Browser-safe shared code loads nothing at run time: that would pass the built-in ban.
  syntaxBlock(
    'shared-browser',
    [`packages/shared/src/**/*.${TS}`],
    [
      'packages/shared/src/rules/**',
      'packages/shared/src/platform-paths.ts',
      'packages/shared/src/config-file.ts',
      'packages/shared/src/openapi/**',
    ],
    [dynamicImport],
  ),
  // Only domain/config may assert a checked `Config`.
  syntaxBlock(
    'bridge-core',
    [`packages/bridge/src/{domain,application}/**/*.${TS}`],
    ['packages/bridge/src/domain/config/**'],
    [...innerLayerSyntax, castToCheckedConfig],
  ),
  syntaxBlock(
    'bridge-outer',
    [`packages/bridge/src/**/*.${TS}`],
    ['packages/bridge/src/{domain,application}/**', ...compositionRoot],
    [castToCheckedConfig],
  ),
  syntaxBlock(
    'bridge-composition',
    compositionRoot,
    [],
    [compositionDynamicImport, castToCheckedConfig],
  ),
];

/** @type {import('eslint').Linter.Config[]} */
const architecture = [
  // Files outside domain and application: only the other-package rule (the layers do the rest).
  ...['bridge', 'client'].map((pkg) => ({
    files: [`packages/${pkg}/src/**/*.${TS}`],
    ignores: ['**/*.test.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [otherPackage[pkg]] }] },
  })),
  ...hexagonLayers,
  ...sharedLayers,
  ...uiLayers,
  {
    // No value-import cycles within a package (tools/architecture/src/cycle-rule.js). Tests are
    // exempt: nothing imports a test file, so it can't be part of a cycle.
    files: [`packages/*/src/**/*.${TS}`],
    ignores: ['**/*.test.ts'],
    rules: { 'architecture/no-cycle': 'error' },
  },
  {
    files: ['e2e/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [e2eImports] }] },
  },
  ...perPackage('domain', [innerLayerImports], innerLayerGlobals),
  ...perPackage('application', [innerLayerImports], innerLayerGlobals),
  {
    files: compositionRoot,
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [processModule, osModule, otherPackage.bridge] },
      ],
      ...compositionGlobals,
    },
  },
  ...syntaxBlocks,
  {
    // shared is consumed by the UI too, so it stays free of Node built-ins. Its Node-only entries
    // (platform-paths, config-file, the OpenAPI generator) are the exception.
    files: [`packages/shared/src/**/*.${TS}`],
    ignores: [
      '**/*.test.ts',
      'packages/shared/src/platform-paths.ts',
      'packages/shared/src/config-file.ts',
      'packages/shared/src/openapi/**',
    ],
    rules: {
      'no-restricted-imports': ['error', { patterns: [builtins, nodeOnlySharedFiles] }],
      ...sharedGlobals,
    },
  },
  {
    // shared/rules is what the cores of bridge and client import, so it is held to their rules:
    // no dependencies, no I/O, no ambient time.
    files: [`packages/shared/src/rules/**/*.${TS}`],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [onlyOtherRules] }],
      ...innerLayerGlobals,
    },
  },
];

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      '**/node_modules/**',
      // Playwright output (the HTML report holds scripts).
      '**/playwright-report/**',
      '**/test-results/**',
      // A test project installed against the packed client in CI: it has no types here.
      'packages/client/test/consumer/**',
      // The web UI's build output (SvelteKit, adapter-node) and generated files.
      'packages/ui/build/**',
      '**/.svelte-kit/**',
      // Design reference (tokens), not app code.
      'docs/implementation/web-ui-design/**',
      // Files the import-cycle rule's test reads; some import each other on purpose.
      'tools/architecture/test/fixtures/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: globals.node,
      parserOptions: {
        projectService: {
          allowDefaultProject: [
            'eslint.config.js',
            'packages/*/test/fixtures/*.mjs',
            'packages/*/test/fixtures/*/*.js',
            'e2e/support/*.mjs',
          ],
        },
        tsconfigRootDir: import.meta.dirname,
        // For every file, not just the Svelte ones: typescript-eslint reloads all TypeScript
        // projects whenever this list differs from the previous file's, which made `eslint .`
        // rebuild the UI program for almost every UI file (2:20 instead of about 25 s).
        extraFileExtensions: ['.svelte'],
      },
    },
    plugins: { architecture: architecturePlugin },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  ...architecture,
  // The web UI (packages/ui): Svelte files, type-checked like the rest.
  ...svelte.configs['flat/recommended'],
  {
    // `*.svelte.ts` (stores with runes) goes through the Svelte parser too, so it needs the TS parser.
    // `extraFileExtensions` comes from the shared block above and must not differ here.
    files: ['packages/ui/**/*.svelte', 'packages/ui/**/*.svelte.ts'],
    languageOptions: {
      parser: svelteParser,
      parserOptions: { parser: tseslint.parser },
    },
  },
  {
    files: ['**/*.test.ts'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-floating-promises': 'off',
    },
  },
  {
    // The demo page's script: plain JavaScript in the browser, in no TypeScript project.
    ...tseslint.configs.disableTypeChecked,
    files: ['examples/inaccessible-checkout/*.js'],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { projectService: false },
    },
  },
  prettier,
);
