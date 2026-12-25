// Reviews what the screen reader read of a whole page against the texts written for it
// (harness/page-structure.ts, `readsWholePage`). Pure, so it can be tried on a recorded transcript.
import { spokenSource } from './patterns.js';

/**
 * The Material Symbols the UI shows. Their names are the icons' text (ligatures), which a screen
 * reader may read when an icon isn't hidden from it. A new icon in the UI goes here.
 */
export const ICON_NAMES = [
  'arrow_downward',
  'bookmark',
  'bookmark_add',
  'build',
  'check_circle',
  'cloud_off',
  'content_copy',
  'delete',
  'delete_sweep',
  'help',
  'left_panel_close',
  'left_panel_open',
  'mic',
  'monitor',
  'pause',
  'play_arrow',
  'radio_button_unchecked',
  'refresh',
  'settings',
  'stop',
  'visibility',
  'warning',
] as const;

/** `text` as the screen reader says it, as `{ words }` matches it; global, to scan a reading. */
const spoken = (text: string): RegExp => new RegExp(spokenSource(text), 'gi');

/**
 * An icon's name, with or without its underscores: at NVDA's default punctuation level an
 * underscore isn't spoken (recorded on the VM).
 */
const iconName = (name: string): RegExp =>
  new RegExp(`(?<![\\w-])${name.split('_').join('[\\s_]*')}(?![\\w-])`, 'i');

/**
 * What NVDA says when say all leaves a container ("out of list  out of region"), alone in an
 * utterance: not an item of the page. NVDA's words with the default settings, recorded on the VM.
 */
const LEAVING = /^(?:\s*out of (?:list|region|grouping|tool bar|table))+\s*$/i;

/**
 * What JAWS adds around a container: the end of one ("list end", "Pages navigation region end",
 * "tool bar end"), with the container's name before it when it has one. Not texts of the page.
 * From a transcript of JAWS on the VM, not yet checked against a second recording.
 */
const END_WORDS =
  '(?:main\\s+region|navigation\\s+region|region|list|tool\\s*bar|table|note|grouping)\\s+end\\b';

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const words = (text: string): string => text.trim().split(/\s+/).map(escapeRegExp).join('\\s+');

/** What a reading is reviewed with besides the texts of the page. */
export interface ReadingContext {
  /** The first part of the page's title: JAWS reads the title when say all starts. */
  readonly title?: string;
  /** The names of the landmarks in the main area: JAWS says "Sessions region" on entering one. */
  readonly landmarks?: readonly string[];
}

/**
 * `utterances` without the screen reader's own words that aren't a text of the page: the title JAWS
 * reads first, the ends of containers, and the name of a landmark on entering it. NVDA says none of
 * them in say all, so for its recordings nothing changes.
 */
function withoutContainerWords(
  utterances: readonly string[],
  { title, landmarks = [] }: ReadingContext,
): string[] {
  const names = ['Pages', ...landmarks].map(words).join('|');
  const ends = new RegExp(`(?:(?:${names})\\s+)?${END_WORDS}`, 'gi');
  const entering =
    landmarks.length === 0
      ? null
      : new RegExp(
          `(?<![\\w-])(?:${landmarks.map(words).join('|')})\\s+region\\b(?!\\s+end)`,
          'gi',
        );
  const titled =
    title === undefined
      ? null
      : new RegExp(`^\\s*${words(title)}\\W+Screenreader Speech Capture\\b`, 'i');
  let first = true;
  return utterances.map((utterance) => {
    let text = utterance;
    if (first && text.trim() !== '') {
      first = false;
      if (titled !== null) text = text.replace(titled, '');
    }
    text = text.replace(ends, ' ');
    if (entering !== null) text = text.replace(entering, ' ');
    return /^\s*end\s*$/i.test(text) ? '' : text;
  });
}

/** The number of an ordered list's item, which NVDA may read on a line of its own ("2."). */
const LIST_NUMBER = /(?<![\w.])\d+\.(?!\w)/g;

interface Span {
  readonly start: number;
  readonly end: number;
}

const overlaps = (a: Span, b: Span): boolean => a.start < b.end && b.start < a.end;

/** Up to 80 characters of `text` around `span`, for a message. */
function around(text: string, span: Span): string {
  const start = Math.max(0, span.start - 30);
  const end = Math.min(text.length, span.end + 30);
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

/**
 * What is wrong with `utterances`, the speech of reading a page from the top, against `reading`,
 * the texts of the page in its visual order. An empty list: nothing is wrong.
 *
 * - **Order:** each text is heard after the one before it. One that isn't is reported, and the
 *   rest are looked for after the last one found.
 * - **Nothing twice:** between the texts, where the screen reader says its roles and states, no
 *   text of the list is heard again: a name said twice is a text more than listed.
 * - **No icon names:** nor is an icon's name ({@link ICON_NAMES}) heard there.
 * - **No empty items:** every utterance holds a text of the list, or a list number, unless it only
 *   leaves containers. An utterance of role and state words alone is an element with nothing to
 *   say ("radio button  not checked", "link").
 */
export function reviewReading(
  said: readonly string[],
  reading: readonly string[],
  context: ReadingContext = {},
): string[] {
  const utterances = withoutContainerWords(said, context);
  const problems: string[] = [];
  // One text, with one space between utterances, so that a text can span two of them.
  const parts: (Span & { text: string })[] = [];
  let text = '';
  for (const utterance of utterances) {
    const normalized = utterance.replace(/\s+/g, ' ').trim();
    if (normalized === '') continue;
    if (text !== '') text += ' ';
    parts.push({ start: text.length, end: text.length + normalized.length, text: normalized });
    text += normalized;
  }

  // Order: each text after the one before it.
  const heard: (Span & { item: string })[] = [];
  let from = 0;
  let previous = 'the start';
  for (const item of reading) {
    const pattern = spoken(item);
    pattern.lastIndex = from;
    const match = pattern.exec(text);
    if (match === null) {
      problems.push(`"${item}" isn't heard after "${previous}"`);
      continue;
    }
    heard.push({ start: match.index, end: match.index + match[0].length, item });
    from = match.index + match[0].length;
    previous = item;
  }

  // Nothing twice, no icon names: in the stretches between the texts.
  const items = [...new Set(reading)];
  const gaps: Span[] = [];
  let gapStart = 0;
  for (const span of [...heard, { start: text.length, end: text.length }]) {
    if (span.start > gapStart) gaps.push({ start: gapStart, end: span.start });
    gapStart = Math.max(gapStart, span.end);
  }
  const at = (gap: Span, match: RegExpExecArray | RegExpMatchArray): Span => {
    const start = gap.start + (match.index ?? 0);
    return { start, end: start + match[0].length };
  };
  for (const gap of gaps) {
    const between = text.slice(gap.start, gap.end);
    for (const item of items) {
      for (const match of between.matchAll(spoken(item))) {
        problems.push(
          `"${item}" is heard once more than listed: "${around(text, at(gap, match))}"`,
        );
      }
    }
    for (const name of ICON_NAMES) {
      const match = iconName(name).exec(between);
      if (match !== null) {
        problems.push(`the icon name "${name}" is heard: "${around(text, at(gap, match))}"`);
      }
    }
  }

  // No empty items: every utterance holds something of the page. A text heard once more counts:
  // that is reported above.
  const whole = { start: 0, end: text.length };
  const pageText = [
    ...heard,
    ...items.flatMap((item) => [...text.matchAll(spoken(item))].map((match) => at(whole, match))),
    ...[...text.matchAll(LIST_NUMBER)].map((match) => at(whole, match)),
  ];
  for (const part of parts) {
    if (LEAVING.test(part.text)) continue;
    if (!pageText.some((span) => overlaps(span, part))) {
      problems.push(`nothing of the page in "${part.text}"`);
    }
  }
  return problems;
}
