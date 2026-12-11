/**
 * Computes the version each package would be published with from the current branch.
 *
 *   tsx tools/release/src/bin/determine-version.ts [--ref <branch>] [--run <n>] [--out <dir>]
 *   tsx tools/release/src/bin/determine-version.ts --merge-title <PR title> [--pr <n>] [--base <ref>]
 *
 * - On the main branch: stable versions from the commit titles since each package's last tag
 *   (`<name>@<version>`). No releasing title → no release.
 * - On other branches: previews `<next version>-<branch slug>.<run>` of every package whose files
 *   changed since the merge base with main, under the npm dist-tag `preview-<branch slug>`.
 *
 * In GitHub Actions it writes `<scope>_version` (empty: nothing to publish), `<scope>_npm_tag` and
 * `<scope>_release` (`true`: tag + GitHub release) to `$GITHUB_OUTPUT` and a table to
 * `$GITHUB_STEP_SUMMARY`. With `--out`, it writes the release notes to `<dir>/<scope>.md`.
 *
 * With a PR title (`--merge-title` or `PR_TITLE`), it shows instead the stable versions `main` would
 * release after squash-merging the PR: the commits on the base (`--base` or `BASE_REF`, default
 * `origin/main`) since each package's last tag, plus the title with ` (#<pr>)` (`--pr` or
 * `PR_NUMBER`). Only the log and the step summary; no `$GITHUB_OUTPUT`, nothing is published.
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { slugify } from '../branch.js';
import { config } from '../config.js';
import { changedFilesSince, commitsSince, currentBranch, lastTaggedVersion } from '../git.js';
import { renderNotes } from '../notes.js';
import { planOnMerge, planPreview, planRelease } from '../plan.js';

const { values } = parseArgs({
  options: {
    ref: { type: 'string' },
    run: { type: 'string' },
    out: { type: 'string' },
    'merge-title': { type: 'string' },
    pr: { type: 'string' },
    base: { type: 'string' },
  },
});

const mergeTitle = values['merge-title'] ?? process.env.PR_TITLE;
if (mergeTitle !== undefined) {
  showOnMerge(mergeTitle);
  process.exit(0);
}

/** What `main` would release after squash-merging a PR with this title. */
function showOnMerge(title: string): void {
  const base = values.base ?? process.env.BASE_REF ?? `origin/${config.mainBranch}`;
  const prText = values.pr ?? process.env.PR_NUMBER;
  const pr = prText === undefined || prText === '' ? null : Number(prText);
  console.log(`Merging into ${base} with the title: ${title}\n`);
  const rows: string[] = [];
  for (const pkg of config.packages) {
    const last = lastTaggedVersion(pkg.name);
    if (last === null) {
      console.error(`No tag ${pkg.name}@<version> found. Tag the last published version first.`);
      process.exit(1);
    }
    const plan = planOnMerge(pkg, last, commitsSince(`${pkg.name}@${last}`, base), title, pr);
    rows.push(`| ${pkg.name} | ${last} | ${plan.version ?? '–'} |`);
    if (plan.version === null) {
      console.log(`${pkg.name}: nothing to release (last ${last})`);
      continue;
    }
    console.log(`${pkg.name}: ${last} → ${plan.version} (${plan.bump})\n\n${renderNotes(plan)}`);
  }
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) {
    const table = ['| Package | Last tag | On merge |', '| --- | --- | --- |', ...rows];
    appendFileSync(
      summary,
      `**Merging this PR (\`${title}\`) would let Publish release from \`${config.mainBranch}\`:**\n\n` +
        `${table.join('\n')}\n`,
    );
  }
}
const ref = values.ref ?? process.env.GITHUB_REF_NAME ?? currentBranch();
const run = Number(values.run ?? process.env.GITHUB_RUN_NUMBER ?? '0');
const onMain = ref === config.mainBranch;
const slug = slugify(ref);
const changed = onMain ? [] : changedFilesSince(`origin/${config.mainBranch}`);
if (values.out !== undefined) mkdirSync(values.out, { recursive: true });

console.log(onMain ? `Branch ${ref}: stable releases\n` : `Branch ${ref}: previews (${slug})\n`);
const outputs: string[] = [];
const rows: string[] = [];
for (const pkg of config.packages) {
  const last = lastTaggedVersion(pkg.name);
  if (last === null) {
    console.error(`No tag ${pkg.name}@<version> found. Tag the last published version first.`);
    process.exit(1);
  }
  const commits = commitsSince(`${pkg.name}@${last}`);
  const plan = onMain
    ? planRelease(pkg, last, commits)
    : planPreview(
        pkg,
        last,
        commits,
        changed.some((f) =>
          [pkg.dir, ...(pkg.extraDirs ?? []), ...config.sharedDirs].some((d) =>
            f.startsWith(`${d}/`),
          ),
        ),
        slug,
        run,
      );
  const npmTag = plan.version === null ? '' : onMain ? 'latest' : `preview-${slug}`;
  outputs.push(
    `${pkg.scope}_version=${plan.version ?? ''}`,
    `${pkg.scope}_npm_tag=${npmTag}`,
    `${pkg.scope}_release=${plan.version !== null && onMain}`,
  );
  rows.push(`| ${pkg.name} | ${last} | ${plan.version ?? '–'} | ${npmTag || '–'} |`);

  if (plan.version === null) {
    console.log(`${pkg.name}: nothing to publish (last ${last})`);
    continue;
  }
  const notes = renderNotes(plan);
  console.log(
    `${pkg.name}: ${last} → ${plan.version} (${plan.bump}, npm tag ${npmTag})\n\n${notes}`,
  );
  if (values.out !== undefined) writeFileSync(join(values.out, `${pkg.scope}.md`), notes);
}

const githubOutput = process.env.GITHUB_OUTPUT;
if (githubOutput) appendFileSync(githubOutput, `${outputs.join('\n')}\n`);
const summary = process.env.GITHUB_STEP_SUMMARY;
if (summary) {
  const kind = onMain ? 'stable releases' : `previews of branch \`${ref}\``;
  const table = [
    '| Package | Last tag | Publish | npm tag |',
    '| --- | --- | --- | --- |',
    ...rows,
  ];
  appendFileSync(summary, `**Publish would release ${kind}:**\n\n${table.join('\n')}\n`);
}
