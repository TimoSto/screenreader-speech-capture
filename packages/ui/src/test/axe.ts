import axe from 'axe-core';
import { expect } from 'vitest';
import { THEMES } from '#lib/core/theme.js';
import '#lib/styles/tokens.css';
import '#lib/styles/global.css';

/** A violation with where it is, for the failure's message. */
const describe = ({ id, nodes }: axe.Result) =>
  nodes.map(({ target, failureSummary }) => `${id} at ${target.join(' ')}: ${failureSummary}`);

/**
 * Checks what is rendered with axe in every theme, so contrast is checked in each. `rules` turns
 * single rules off; say why where you pass it.
 */
export async function expectNoAxeViolations(
  context: Element,
  rules: Readonly<Record<string, { enabled: boolean }>> = {},
): Promise<void> {
  const root = document.documentElement;
  const before = root.dataset.theme;
  // A color in transition to the next theme's would be measured as it happens to be.
  const still = document.createElement('style');
  still.textContent = '*, *::before, *::after { transition: none !important; }';
  document.head.append(still);
  try {
    for (const { value } of THEMES) {
      root.dataset.theme = value;
      const results = await axe.run(context, {
        rules: {
          // It flags an icon button's ligature text ("play_arrow"), a glyph and not a visible label,
          // and the session rows, whose name starts with the title but words the line below it for
          // listening (docs/implementation/decisions.md#the-ui-builds-its-own-lists-instead-of-using-md-list).
          'label-content-name-mismatch': { enabled: false },
          ...rules,
        },
      });
      expect({ theme: value, violations: results.violations.flatMap(describe) }).toEqual({
        theme: value,
        violations: [],
      });
    }
  } finally {
    still.remove();
    if (before === undefined) delete root.dataset.theme;
    else root.dataset.theme = before;
  }
}
