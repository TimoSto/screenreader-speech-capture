// The front matter of one dossier file: split off, parsed as YAML and checked by its kind's schema
// (docs/usage/dossiers.md#format).
import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import * as v from 'valibot';
import { parse } from 'yaml';
import { DOSSIER_VERSION, isDossierName, type DossierDocument } from '../../../domain/dossier.js';

const name = v.pipe(v.string(), v.check(isDossierName, 'must be a lowercase kebab-case name'));
const names = v.array(name);
const text = v.pipe(v.string(), v.trim(), v.minLength(1, 'must not be empty'));
const version = v.literal(DOSSIER_VERSION, `must be ${DOSSIER_VERSION}`);
const host = v.pipe(
  v.string(),
  v.regex(/^[a-z0-9.-]+(:\d+)?$/i, 'must be a host name, without a scheme or path'),
);

const SCHEMAS = {
  app: v.strictObject({
    dossier: version,
    environments: v.pipe(
      v.record(name, v.picklist(['test', 'production'], 'must be test or production')),
      v.check((e) => Object.keys(e).length > 0, 'needs at least one environment'),
    ),
    uiLanguage: v.optional(text),
    uses: v.optional(names),
    productionHosts: v.optional(v.array(host)),
    destructive: v.optional(v.array(text)),
    loginPaths: v.optional(
      v.array(
        v.pipe(
          v.string(),
          v.regex(/^\/(?!\/)[^?#\s]*$/, 'must start with one "/", relative to the base URL'),
        ),
      ),
    ),
  }),
  page: v.strictObject({
    dossier: v.optional(version),
    path: v.optional(
      v.pipe(v.string(), v.regex(/^\/(?!\/)/, 'must start with one "/", relative to the base URL')),
    ),
  }),
  workflow: v.strictObject({
    dossier: v.optional(version),
    page: name,
    'read-only': v.optional(v.boolean('must be true or false')),
    notes: v.optional(names),
    apps: v.optional(names),
    draft: v.optional(v.literal(true, 'must be true: to accept the workflow, delete the line')),
  }),
  note: v.strictObject({
    dossier: version,
    loginHosts: v.optional(v.record(host, text)),
    productionHosts: v.optional(v.array(host)),
    destructive: v.optional(v.array(text)),
  }),
  labels: v.strictObject({ dossier: version }),
};

/** Keys that stand for something a dossier must never hold. */
const FORBIDDEN = /password|passwd|secret|token|otp|approv|^url$|^base[-_]?url$/i;

/** Removes the forbidden keys of `value`, at any depth, and returns their paths. */
function takeForbidden(value: unknown, at: string[] = []): string[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) => {
    if (!FORBIDDEN.test(key)) return takeForbidden(inner, [...at, key]);
    delete (value as Record<string, unknown>)[key];
    return [[...at, key].join('.')];
  });
}

/** The YAML between the `---` lines at the start, and the markdown after it. */
function split(
  content: string,
): { yaml: string; body: string; bodyLine: number } | { error: string } {
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines[0]?.trimEnd() !== '---') return { yaml: '', body: lines.join('\n'), bodyLine: 1 };
  const end = lines.findIndex((line, i) => i > 0 && line.trimEnd() === '---');
  if (end === -1) return { error: 'the front matter is not closed with a "---" line' };
  return {
    yaml: lines.slice(1, end).join('\n'),
    body: lines.slice(end + 1).join('\n'),
    bodyLine: end + 2,
  };
}

function describe(issue: v.BaseIssue<unknown>): string {
  const field = v.getDotPath(issue);
  if (field === null) return 'the front matter must be `key: value` lines';
  if (issue.type === 'strict_object') {
    return issue.expected === 'never'
      ? `unknown field \`${field}\``
      : `missing required field \`${field}\``;
  }
  return `\`${field}\`: ${issue.message}`;
}

const lowerCase = (hosts: readonly string[] = []) => hosts.map((h) => h.toLowerCase());

/** The document of `content`, or what is wrong with it. */
export function readDocument(
  kind: DossierDocument['kind'],
  path: string,
  content: string,
): { document: DossierDocument } | { problems: string[] } {
  const parts = split(content);
  if ('error' in parts) return { problems: [parts.error] };
  let data: unknown;
  try {
    // `error`: the parser's warnings must not be printed next to the command's output.
    data = parse(parts.yaml, { logLevel: 'error' }) ?? {};
  } catch (error) {
    const [first] = errorMessage(error).split('\n');
    return { problems: [`the front matter is not valid YAML: ${first ?? ''}`] };
  }
  const forbidden = takeForbidden(data).map(
    (field) => `\`${field}\`: passwords, secrets, approvals and base URLs never go into a dossier`,
  );
  const checked = v.safeParse(SCHEMAS[kind], data);
  if (!checked.success) return { problems: [...forbidden, ...checked.issues.map(describe)] };
  if (forbidden.length > 0) return { problems: forbidden };
  switch (kind) {
    case 'app': {
      const app = checked.output as v.InferOutput<typeof SCHEMAS.app>;
      return {
        document: {
          kind,
          path,
          uses: app.uses ?? [],
          environments: app.environments,
          productionHosts: lowerCase(app.productionHosts),
          loginPaths: app.loginPaths ?? [],
          uiLanguage: app.uiLanguage,
          destructive: app.destructive ?? [],
          body: parts.body,
        },
      };
    }
    case 'workflow': {
      const workflow = checked.output as v.InferOutput<typeof SCHEMAS.workflow>;
      return {
        document: {
          kind,
          path,
          page: workflow.page,
          notes: workflow.notes ?? [],
          apps: workflow.apps ?? [],
          body: parts.body,
          readOnly: workflow['read-only'] === true,
        },
      };
    }
    case 'note': {
      const note = checked.output as v.InferOutput<typeof SCHEMAS.note>;
      const loginHosts = Object.fromEntries(
        Object.entries(note.loginHosts ?? {}).map(([h, label]) => [h.toLowerCase(), label]),
      );
      return {
        document: {
          kind,
          path,
          loginHosts,
          productionHosts: lowerCase(note.productionHosts),
          destructive: note.destructive ?? [],
          body: parts.body,
        },
      };
    }
    case 'labels':
      return { document: { kind, path, body: parts.body, bodyLine: parts.bodyLine } };
    default:
      return { document: { kind, path, body: parts.body } };
  }
}
