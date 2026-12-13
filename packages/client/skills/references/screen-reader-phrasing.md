# Screen reader phrasing

The words NVDA and JAWS add to a page's text: roles, states, containers, positions, help texts.
Their **program language** picks the words, not the voice and not the page's `lang` (ask the user
for it with the screen reader). Open the one file that matches, before you write the expected
announcements or judge a transcript:

- NVDA, English: [phrasing/nvda-en.md](phrasing/nvda-en.md)
- NVDA, German: [phrasing/nvda-de.md](phrasing/nvda-de.md)
- JAWS, English: [phrasing/jaws-en.md](phrasing/jaws-en.md)
- JAWS, German: [phrasing/jaws-de.md](phrasing/jaws-de.md)

Another program language: take the English file for the meaning and expect other words.

## Using the words

- **An expected announcement** is the page's text as written plus the screen reader's words from
  the file, matched by meaning: `--regex` or `--normalize` in the CLI, `{ words }` or a regular
  expression in a test. A test for both screen readers lists both words
  (`/half checked|partially checked/`).
- **Help texts and key echo** that a file lists under "Not the page" are the screen reader's own.
  Judge only the rest of the step.
- **A word missing from the file**, or another one where the file has one: the screen reader's
  version or verbosity can differ (recorded December 2026, Chrome, default verbosity). Record it
  again and say so in the report; a page finding needs more than a word that differs.
