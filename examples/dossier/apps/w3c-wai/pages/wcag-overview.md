---
path: /WAI/standards-guidelines/wcag/
---

# WCAG 2 Overview

An information page for people who want the technical standard, such as web developers and makers of
authoring or testing tools. They get an overview and go on to the right document.

**Page title:** starts with "WCAG 2 Overview", then the names of the site.

## Top bar

- The link "Skip to Content".
- The link "Change Text Size or Colors".
- "This page in:" with the languages. The current one is plain text, the others are links, each in
  its own language: Čeština, Español, Français, 日本語, Polski. The same links are in the box
  "Languages/Translations" below the sidebar.
- The link "All Translations".
- A button that folds these options away, all but "Skip to Content". It reads "Hide Options" while they
  are shown and "Show Customization, Languages, Translations" while they are hidden. It is expanded or
  collapsed. Locator: `#showoptions`.

## Article

Headings, in order:

1. WCAG 2 Overview
   2. Summary
   2. Introduction
   2. Who WCAG is for
   2. What is in WCAG 2
      3. Supporting material and supplemental guidance
   2. WCAG 2.0, 2.1, 2.2
   2. Translations
   2. ISO/IEC 40500, EAA, EN 301 549
   2. Who develops WCAG
   2. More about WCAG
      3. Frequently asked questions (FAQ)
      3. JSON machine-readable files
      3. WCAG 3
   2. Help improve this page

- **Summary:** what the page is about, and quick links to the most used documents.
- **"Page Contents":** 8 links, one for each section from "Introduction" to "More about WCAG".
- **"Help improve this page":** "E-mail", "Fork & Edit on GitHub" and "New GitHub Issue". A test
  doesn't use them.
- **"Back to Top":** a link that appears in the corner after scrolling down.

## What is announced on changes

- Following a link in "Page Contents": the section's heading with its level. Reading continues from
  there.
- Folding the options away or showing them: "collapsed" or "expanded", with focus still on the button.
  The new label may be announced too, but needn't be.
- Choosing a language: the title of the new page, in that language.

## The translations

Each is a page of its own with the same layout. A notice above the text says that volunteers made the
translation and, if so, that the English original has changed since. The sections can therefore differ
from the English page.

## Start state

The page remembers whether the options are hidden, also after a reload. Start with the options shown,
and show them again at the end.

## Known and accepted

- The text, the dates and the list of languages change now and then. Compare with what the page shows
  on the day of the test. A difference from this file alone is not a finding.
- The header with the search, the main navigation, the breadcrumb, the sidebar and the footer belong to
  the whole site. A test passes through them but doesn't judge them.
