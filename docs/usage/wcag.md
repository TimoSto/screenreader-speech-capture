# WCAG criteria

Which success criteria of the [Web Content Accessibility Guidelines](https://www.w3.org/TR/WCAG22/)
the captured speech gives evidence for, and what you have to check besides. The numbers and levels are
the same in WCAG 2.1 and 2.2.

**Speech is evidence, not a verdict.** A person decides whether a criterion is met. A passing speech test
doesn't show conformance, and unexpected speech doesn't prove a failure: the cause can be the page, the
browser, the screen reader or the setup ([Limitations](limitations.md)).

| Success criterion | What the speech can show | What to check besides |
|---|---|---|
| 1.1.1 Non-text Content (A) | An image or icon control has no text alternative or the wrong one, or a file name is read instead | Whether the text fits the image; whether a silent image is really decorative |
| 1.3.1 Info and Relationships (A) | Headings, lists, tables, landmarks or required fields aren't announced as such | Which relationships the page shows visually |
| 1.3.2 Meaningful Sequence (A) | The order in which the page is read | Whether the order changes the meaning |
| 2.1.1 Keyboard (A) | Which controls the keys reached and what was said on activating them | Every other function of the page; use without a screen reader |
| 2.1.2 No Keyboard Trap (A) | The focus stays in the same component, press after press | Whether the page explains another way out |
| 2.4.1 Bypass Blocks (A) | Skip links, headings and landmarks to jump by | Whether blocks repeat across pages |
| 2.4.2 Page Titled (A) | The title that is read | Whether it describes the page's topic or purpose |
| 2.4.3 Focus Order (A) | The order of the focused controls, and where the focus is after a dialog closes | Whether the order keeps meaning and operation |
| 2.4.4 Link Purpose (In Context) (A) | The link text as it is read | The context around the link |
| 2.4.6 Headings and Labels (AA) | The text of headings and labels | Whether they describe their topic or purpose |
| 3.2.1 On Focus (A) | Another window, page or control is announced when a control gets the focus | What changed on the screen |
| 3.2.2 On Input (A) | The same, when a value is changed | Whether the user was told beforehand |
| 3.3.1 Error Identification (A) | Whether an error message is read, and its text | Whether the message is there as text and names the field |
| 3.3.2 Labels or Instructions (A) | A field is read without a label or instruction | Whether they are visible |
| 3.3.3 Error Suggestion (AA) | Whether a correction is read with the error | Whether a correction is known |
| 4.1.2 Name, Role, Value (A) | A missing or wrong name, role, state or value | The markup, since screen readers also guess names |
| 4.1.3 Status Messages (AA) | A status message that appears without the focus moving to it isn't read | The markup: role or live region. Silence alone [proves nothing](limitations.md#what-can-be-lost-or-differ) |

The agent skill `screenreader-audit` cites these criteria in its reports, by
[its own rules](../../packages/client/skills/screenreader-audit/references/report-template.md#wcag-references).

## What it can't show

- **Visual criteria**, such as contrast, reflow, text spacing, visible focus and target size.
- **Audio and video**, such as captions and audio description.
- **All other criteria** not in the table. Use a checker, a visual check and a manual review for them.
- **Conformance.** That is claimed for full pages and for one of the levels A, AA or AAA, and needs every
  criterion of that level and of the levels below it. A speech test covers one workflow with one screen
  reader.
