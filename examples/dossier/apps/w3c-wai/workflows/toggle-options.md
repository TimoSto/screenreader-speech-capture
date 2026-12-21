---
page: wcag-overview
read-only: true
---

# Hide the options and show them again

Someone who doesn't need the languages folds the top bar's options away. Start at the top of the page
with the options shown.

## Setup and reset

- **Needs:** the options in the top bar are shown. The page remembers when they are hidden (source:
  visible UI).

## Steps

1. Go to the button "Hide Options" (route: next button; Tab route: next control from the top). The options are
   shown (source: visible UI).
2. Activate it. The language links, "Change Text Size or Colors" and "All Translations" disappear, and
   the same button now offers to show them (source: visible UI).
3. Go one control back (route: previous control). It is "Skip to Content", as the links between are hidden
   (source: visible UI).
4. Return to the button and activate it. The options are back (source: visible UI).
5. Go one control back (route: previous control). It is "All Translations" (source: visible UI).

If a step fails, still show the options again: the page remembers the choice.

## Pass criteria

The person knows at any time whether the options are hidden or shown, and hidden links can't be reached.
