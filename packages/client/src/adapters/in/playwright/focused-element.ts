// The focused element of a page, for `walkKeys` (docs/usage/client.md#walking-with-a-key): its role
// and accessible name from Playwright's ARIA snapshot. A diagnostic only, so anything unexpected
// gives `undefined`, never an error.
import type { FocusedElement } from '../../../domain/key-walk.js';

/** How long one read may wait for the element, in ms: focus can move away after `count()`. */
export const FOCUS_READ_TIMEOUT = 500;

/** What reading the focus needs of a Playwright `Page`, so a page can be passed as it is. */
export interface FocusPage {
  locator(selector: string): {
    last(): {
      count(): Promise<number>;
      ariaSnapshot(options?: { mode?: 'ai'; timeout?: number }): Promise<string>;
    };
  };
}

/**
 * The element of `page` that has focus. `undefined`: nothing in the page has it (it is in the
 * browser's toolbar, or in an iframe, which `:focus` doesn't reach), or it couldn't be read.
 */
export async function readFocused(page: FocusPage): Promise<FocusedElement | undefined> {
  try {
    // An open shadow root's host matches `:focus` too, before the element inside: take the last.
    const element = page.locator('*:focus').last();
    if ((await element.count()) === 0) return undefined;
    return focusedFromSnapshot(
      await element.ariaSnapshot({ mode: 'ai', timeout: FOCUS_READ_TIMEOUT }),
    );
  } catch {
    return undefined;
  }
}

const ROLE_AND_NAME = /^([a-z]+)(?: "((?:[^"\\]|\\.)*)")?(?: \[[^\]]*\])*(?::|$)/;

/**
 * Role and name from the first line of an ARIA snapshot in `ai` mode, such as
 * `- textbox "Email" [active] [ref=e3]: a@b` or `- 'button "Say \"hi\": now" [active] [ref=e2]'`.
 * The `ai` mode, unlike the default one, keeps an element without a role (`generic`), so the first
 * line is the element itself, not a child. `[active]` is not required: inside a shadow root
 * Playwright doesn't tag the element, because `document.activeElement` is the shadow host.
 */
export function focusedFromSnapshot(snapshot: string): FocusedElement | undefined {
  const line = snapshot.split('\n', 1)[0]!.trimStart();
  if (!line.startsWith('- ')) return undefined;
  const key = unquoteKey(line.slice(2));
  const match = key === undefined ? null : ROLE_AND_NAME.exec(key);
  // `- text: …` is a text node, never the focused element.
  if (match === null || match[1] === 'text') return undefined;
  const name = match[2] === undefined ? '' : decodeName(match[2]);
  return name === undefined ? undefined : { role: match[1]!, name };
}

/** A YAML key in single quotes (`''` is a quote) unquoted; a plain one as it is. */
function unquoteKey(text: string): string | undefined {
  if (!text.startsWith("'")) return text;
  const end = /'(?!')/.exec(text.slice(1).replaceAll("''", '\0\0'));
  return end === null ? undefined : text.slice(1, end.index + 1).replaceAll("''", "'");
}

function decodeName(quoted: string): string | undefined {
  try {
    const name: unknown = JSON.parse(`"${quoted}"`);
    return typeof name === 'string' ? name : undefined;
  } catch {
    return undefined;
  }
}
