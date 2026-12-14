// The glossaries of an app: `apps/<app>/labels/<lang>.md`, one table per UI language other than the
// app's `uiLanguage` (docs/usage/dossiers.md#glossaries).

/** One row of a glossary table: the primary-language text, its translation, where it is used. */
export interface GlossaryRow {
  text: string;
  /** Empty: not known yet. `same`: the same text in this language. */
  translation: string;
  /** Empty: anywhere in the app; else a page, a workflow or `shared/<note>`. */
  where: string;
  /** The row's line in the file. */
  line: number;
}

/** The marker for a text that stays the same in this language. */
export const SAME = 'same';

const TAG = /^[a-z]{2,3}(-[a-z]{4})?(-([a-z]{2}|\d{3}))?(-([a-z\d]{5,8}|\d[a-z\d]{3}))*$/i;

/** Whether `tag` is a BCP 47 language tag of the usual shape (`de`, `pt-BR`, `sr-Latn-RS`). */
export function isLanguageTag(tag: string): boolean {
  return TAG.test(tag);
}

/** The lines of `body` that are not inside a fenced code block, numbered from `first`. */
function unfenced(body: string, first = 1): { text: string; line: number }[] {
  const lines: { text: string; line: number }[] = [];
  let fenced = false;
  body.split(/\r?\n/).forEach((text, i) => {
    if (/^\s*(```|~~~)/.test(text)) fenced = !fenced;
    else if (!fenced) lines.push({ text, line: i + first });
  });
  return lines;
}

/** The cells of a table line, trimmed, with `\|` read as a `|`. */
function cells(line: string): string[] {
  const inner = line
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '');
  return inner.split(/(?<!\\)\|/).map((cell) => cell.trim().replaceAll('\\|', '|'));
}

const isSeparator = (row: string[]) => row.every((cell) => /^:?-+:?$/.test(cell));

/**
 * The first table of a glossary, or what is wrong with it. `columns` are the header the table must
 * have: the primary language, this language and `where`. `firstLine` is the body's line in the file.
 */
export function readGlossary(
  body: string,
  columns: readonly [string, string, string],
  firstLine = 1,
): { rows: GlossaryRow[]; problems: string[] } {
  const lines = unfenced(body, firstLine);
  const start = lines.findIndex((l) => l.text.trim().startsWith('|'));
  const header = start === -1 ? undefined : lines[start];
  const expected = `| ${columns.join(' | ')} |`;
  if (header === undefined) return { rows: [], problems: [`needs a table: ${expected}`] };
  const got = cells(header.text);
  if (got.length !== 3 || got.some((cell, i) => cell.toLowerCase() !== columns[i]?.toLowerCase())) {
    return { rows: [], problems: [`line ${header.line}: the table's header must be ${expected}`] };
  }
  const rows: GlossaryRow[] = [];
  const problems: string[] = [];
  for (const { text, line } of lines.slice(start + 1)) {
    if (!text.trim().startsWith('|')) break;
    const row = cells(text);
    if (isSeparator(row)) continue;
    const [primary = '', translation = '', where = ''] = row;
    if (row.length !== 3)
      problems.push(`line ${line}: a row needs 3 cells, this one has ${row.length}`);
    else if (primary === '') problems.push(`line ${line}: the first cell is empty`);
    else rows.push({ text: primary, translation, where, line });
  }
  return { rows, problems };
}

/** Whether `body` has a `## <title>` heading outside code blocks. */
export function hasSection(body: string, title: string): boolean {
  return unfenced(body).some((l) => l.text.trim() === `## ${title}`);
}

/**
 * The quoted texts (`"…"`) of the `## Steps` section that hold a letter (not plain numbers), outside
 * a `(source: …)`.
 */
export function quotedInSteps(body: string): string[] {
  const steps: string[] = [];
  let inSteps = false;
  for (const { text } of unfenced(body)) {
    const heading = /^(#{1,6})\s+(.*?)\s*$/.exec(text);
    if (heading && (heading[1] ?? '').length <= 2) {
      inSteps = heading[1] === '##' && heading[2] === 'Steps';
    } else if (inSteps) {
      steps.push(text.trim());
    }
  }
  // Joined, so a quote that wraps onto the next line stays one quote. A source names a spec, not
  // the UI: `(source: spec "Loans", 2)`.
  const text = steps.join(' ').replace(/\(source:[^)]*\)/g, '');
  const quotes = [...text.matchAll(/"([^"]+)"/g)].map(([, quote = '']) => quote);
  return [...new Set(quotes.filter((quote) => /\p{L}/u.test(quote)))];
}
