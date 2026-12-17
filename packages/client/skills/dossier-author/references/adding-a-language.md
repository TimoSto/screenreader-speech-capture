# Adding a UI language

The files stay in the app's `uiLanguage`. The new language gets one glossary,
`apps/<app>/labels/<lang>.md`, in [the format](../../references/dossier-format.md#glossaries). Before
you start, `app.md` needs `uiLanguage` as a language tag. If it has none, ask which language the files
quote and add it.

## Get the page into the language

Ask how the app switches: a path prefix, a subdomain, a menu, the browser's language, a profile
setting. Find out by looking where you can. A menu that only changes the view is looking. A setting
saved in a profile is a change: ask for a yes for that one action. On the bridge's browser, the
browser's language is the VM's: if that is the only way, ask the user to switch it. Write what works
into `## Switching`. If the sign-in has its own path in that language, add it to `loginPaths`.

## Fill the table

Walk the app's files in this order: `destructive` (its own and that of its shared notes), the workflows' steps, the pages, the shared notes
the app uses. For each quoted text, open the place where it shows in the new language and take its
text from the screenshot, never from the tree and never from your own translation.

- **The same text in both languages** (a name from the app's configuration, test data): `same`.
- **Only a change shows it** (an error message, a success text, a confirmation dialog): on a test
  system ask for that one action, as in the interview. Otherwise, or if the user says no, leave the cell
  empty and add an entry to `questions.md`: which text, where, and that it needs the
  translation from the page.
- **Two places, two texts** for one primary text: one row each, with the page, workflow or
  `shared/<note>` in `where`.
- **A message with a value in it**: one row, with the value the steps use.
- **Numbers and dates** shown in another format: a line in `## Formats`, not a row.

Every `destructive` action needs a filled row. If you can't see one, ask the user for its exact text
before you write the file: the validator refuses the folder without it.

## Write and check

Write the glossary, then `app-dossier validate`. Each warning about a quoted text without a row is a text
you skipped: add it, or, if it is test data, add it as `same`. Play back the empty cells and the
questions you added.
