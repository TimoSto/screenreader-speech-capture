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

## The screen reader's setup

The bridge reports none of this, so ask the user, keep it in `settings.md`
([local data](local-data.md#settingsmd)) and name it in every report header, in this order:

- **NVDA or JAWS** and its **version**. The user finds it in the screen reader's menu (NVDA: Help →
  About; JAWS: Help → About JAWS); otherwise write "version unknown". Don't open the menu yourself.
- **Program language:** the language of its menus and messages. It picks the words for roles and
  states, so it picks the file above.
- **Voice language:** the language the voice reads in. It can differ from the program language (an
  English voice with a German NVDA says "Überschrift, Ebene 1").
- **Verbosity** and the **keyboard layout** (desktop or laptop).

When nobody knows the program language, the first role word in the captured speech shows it
("Fenster", "Überschrift": German). Use it as a guess, say so, and ask the user to confirm it.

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
