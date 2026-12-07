import { cpSync, existsSync, globSync, readFileSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  installedPackageDir,
  packageDirsOf,
  readNotice,
  readViteLicenses,
  writeNotices,
} from '@screenreader-speech-capture/notices';
import { defineConfig } from 'tsdown';

// The web UI (`packages/ui`, a SvelteKit BFF built with adapter-node) ships inside the package as
// `dist/ui`; the bridge mounts its `handler.js` (src/adapters/in/web-ui/ui-mount.ts). `pnpm -r`
// builds the UI first because the bridge depends on it.
const ui = fileURLToPath(new URL('../ui', import.meta.url));
const uiBuild = join(ui, 'build');
if (!existsSync(`${uiBuild}/handler.js`)) {
  throw new Error(`The web UI is not built (${uiBuild}/handler.js is missing): run \`pnpm build\``);
}

// `dist/ui` ships without a `node_modules`: a bare import left in the server build (adapter-node
// keeps `dependencies` external; see `ssr.noExternal` in packages/ui/vite.config.ts) would crash the
// UI on a global install with ERR_MODULE_NOT_FOUND.
const bare = /^\s*import\s+(?:[^'"\n]*?\sfrom\s+)?["']([^.'"/][^'"]*)["']/gm;
const unbundled = new Set<string>();
for (const file of globSync('server/**/*.js', { cwd: uiBuild })) {
  for (const [, id] of readFileSync(`${uiBuild}/${file}`, 'utf8').matchAll(bare)) {
    if (!id!.startsWith('node:')) unbundled.add(id!);
  }
}
if (unbundled.size > 0) {
  throw new Error(`The web UI imports packages it does not bundle: ${[...unbundled].join(', ')}`);
}

// The UI's Vite licence reports (one per client and server build, `build.license` in
// packages/ui/vite.config.ts), with its precompressed copies.
const uiLicenseReport = 'third-party-licenses.json';

/**
 * Whether a file of the UI build ships in `dist/ui`. Not the source maps, not the licence reports
 * (THIRD_PARTY_NOTICES.md holds them) and not the fonts of the server build: only the client's are
 * served.
 */
function shipsInDistUi(path: string): boolean {
  const file = relative(uiBuild, path).split(sep).join('/');
  return !(
    file.endsWith('.map') ||
    basename(file).startsWith(uiLicenseReport) ||
    (file.startsWith('server/') && /\.woff2?$/.test(file))
  );
}

export default defineConfig({
  entry: { cli: 'src/bin/cli.ts' },
  format: 'esm',
  platform: 'node',
  target: 'node22',
  // `shared` is private and never published: bundle it into the bridge.
  // `valibot` comes in with `shared` (the API contract's schemas), so users don't install it.
  // Anything else that would end up in the bundle fails the build.
  deps: {
    alwaysBundle: [/^@screenreader-speech-capture\/shared/],
    onlyBundle: ['valibot'],
  },
  hooks: {
    'build:done': ({ options, chunks }) => {
      cpSync(uiBuild, join(options.outDir, 'ui'), { recursive: true, filter: shipsInDistUi });
      // docs/implementation/development.md#third-party-notices
      const uiPackage = JSON.parse(readFileSync(join(ui, 'package.json'), 'utf8')) as {
        dependencies: Record<string, string>;
      };
      writeNotices(join(options.outDir, 'THIRD_PARTY_NOTICES.md'), 'The bridge', [
        ...packageDirsOf(
          chunks.flatMap((chunk) => ('moduleIds' in chunk ? chunk.moduleIds : [])),
        ).map(readNotice),
        ...globSync(`**/${uiLicenseReport}`, { cwd: uiBuild }).flatMap((file) =>
          // `@lit-labs/ssr-dom-shim` ships no licence file; it is in lit's repository and licence.
          readViteLicenses(join(uiBuild, file), { '@lit-labs/ssr-dom-shim': 'lit' }),
        ),
        // The fonts come in through CSS, which Vite's reports leave out.
        ...Object.keys(uiPackage.dependencies).map((name) =>
          readNotice(installedPackageDir(ui, name)),
        ),
      ]);
    },
  },
});
