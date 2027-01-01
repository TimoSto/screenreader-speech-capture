# Example: a checkout that passes axe and can't be used with a screen reader

**The bugs on this page are deliberate. Don't copy from it.**

A small checkout page with six accessibility bugs. [axe-core](https://github.com/dequelabs/axe-core)
4.14.1 reports no violation and nothing to review with its default rules, neither on the loaded page
nor with a bug on screen. With a screen reader, a customer hears a wrong name on a button, misses
another button with `Tab`, and doesn't hear which delivery they are choosing, why their voucher is
refused, that it was applied, or why the order isn't placed.

| What the customer does | What they see | What NVDA says about it | The cause | Criterion to check |
|---|---|---|---|---|
| Moves with `Tab` to the bin next to "Paper filters" | A bin icon in the row of the paper filters | "Remove coffee grinder": they would remove the wrong item, or think they are still in the first row | The `aria-label` was copied with the button | 1.1.1 Non-text Content |
| Opens **Delivery** and presses `Down` | "Express, 15 euros" is highlighted | Nothing | The highlight is only a CSS class: `aria-activedescendant` is missing | 4.1.2 Name, Role, Value |
| Presses `Tab` after **Email** | A button **Add gift message** | "Add voucher": the gift message is skipped. It is only found in browse mode, by reading on or jumping between buttons | A `<div role="button">` without `tabindex` | 2.1.1 Keyboard |
| Applies the voucher code `SUMMER` | "This code has expired" at the bottom of the window | Nothing | The message is outside the open modal dialog, where the browser hides everything from screen readers | 4.1.3 Status Messages |
| Applies the voucher code `WELCOME` | "Voucher applied, you save 5 euros" | Only the button that gets the focus back | The `role="status"` element is added together with its text; screen readers announce changes of one that is already there | 4.1.3 Status Messages: the role is there, but [ARIA22](https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA22) expects the element on the page before the message |
| Selects **Place order** without an email | A red error under **Email** | Nothing | The error isn't connected to the field and has no status role, and the focus stays on the button | 4.1.3 Status Messages |

The last column names the [WCAG](https://www.w3.org/TR/WCAG22/) success criterion to look at first. The
speech is evidence, not a verdict: a person decides whether a criterion is met
([WCAG criteria](../../docs/usage/wcag.md)).

axe isn't wrong here: it checks the markup of one moment against its rules, and the markup is valid.
Whether a name fits its row, or a key press is followed by an announcement, isn't in its rules.

You don't need a screen reader for every one of them. A Playwright test finds the wrong name with
`toHaveAccessibleName` and the skipped button with `toBeFocused`, if somebody thinks of checking it.
Playwright's accessibility snapshot doesn't help with the two vouchers: it shows the status with its
text, as in the version without the bugs.

`index.html?fixed` is the same page without the bugs. In [`checkout.js`](checkout.js), each fix is next
to its bug (`if (fixed)`).

## Open it

Open [`index.html`](index.html) from a clone of this repository in a browser. The link at the top
switches between the two versions.

To hear or record it, the browser on the Windows VM must reach it. Serve the folder on your machine
and open `http://<your-ip>:8000/` on the VM:

```bash
python3 -m http.server 8000 --directory examples/inaccessible-checkout
```

## The tests

They are in the [Playwright example](../playwright), in `tests/checkout/`, and serve the page themselves:

```bash
# axe on both versions, in six states each: runs in your own Chrome, no VM needed
pnpm --filter @screenreader-speech-capture/example-playwright test:checkout axe

# what the screen reader says: needs the VM
pnpm --filter @screenreader-speech-capture/example-playwright test:checkout checkout.spec
```

[Set up the Playwright example](../playwright/README.md#run-them) first.

`checkout.spec.ts` runs the same six tests on both versions. They pass on the fixed one and fail on
the broken one. Playwright expects those failures (`test.fail`), so the run as a whole passes; take out
the `test.fail` line to see them:

```text
Error: expect(said).toSay: the recording said nothing
Expected: words "Enter a valid address"
Said:
  (nothing)
```
