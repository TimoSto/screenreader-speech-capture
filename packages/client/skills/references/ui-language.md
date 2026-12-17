# The UI language of a run

A dossier quotes the UI in one language, the app's `uiLanguage`. A glossary,
`apps/<app>/labels/<lang>.md`, holds the texts of one more language
([format](dossier-format.md#glossaries)). The UI language is not the screen reader's program
language, which picks the words for roles and states
([phrasing](screen-reader-phrasing.md#the-screen-readers-setup)). A German UI can run under an
English NVDA.

## Pick it

- The app has no glossary: the run language is `uiLanguage`. Ask nothing.
- Otherwise take the language from the request. If it names none, ask once, in the first message
  you send anyway, and offer `uiLanguage` and every language that has a glossary.
- A language with neither: stop before the first step and say so. Never fall back to `uiLanguage`:
  every quoted text would mismatch.

## Switch the app into it

Do what the glossary's `## Switching` says (a path prefix, a subdomain, a menu, the browser's
language). If switching saves a setting in a profile, it changes data: name it with the other changes
and get a yes first. Check that the page is in that language before the first step. A page `path`
gets the prefix that `## Switching` names.

## Translate the files before you rehearse

Look up every quoted text of the setup and reset, the steps, outcomes, pass criteria, the page file
and `destructive` in the glossary: a row with the same text and `where` (the page, the workflow or `shared/<note>`) first,
then one with an empty `where`. In a workflow with `apps`, use the glossary of the app that shows the text;
every app the workflow enters needs one for the run's language.

| The cell | Use |
|---|---|
| a text | that text |
| `same` | the primary text as it is |
| empty, or no row | nothing: the label is **unknown**. Find the control by its role, place and locator, never by a guess. Call this a gap, not a finding |

Apply the glossary's `## Formats` to numbers and dates in outcomes. Never translate anything
yourself, not even an obvious word: system names, error texts and abbreviations are often not what
you would guess.

A `destructive` action without a translation makes the folder invalid. Don't run before it's fixed.

## In the report and afterwards

Record the UI language in the report's header. After the report, propose glossary rows for each
unknown label you saw, with the text the page showed and where it was. Treat them like any other
dossier change: write them only with a yes, then validate.
