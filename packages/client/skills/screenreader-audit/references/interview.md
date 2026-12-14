# Interview guide

`SKILL.md` says when the interview is done. Until then, keep asking. This is for a run without an app
dossier.

## How to ask

- Ask in small batches (2-4 questions). Start with the decisions others depend on, and pick the next
  questions from the answers.
- Offer your best guess as the default, so the user can just confirm.
- A vague answer ("just test it") gets a follow-up.
- If the user doesn't know an outcome, propose one from the visible UI or the specs and ask them to
  accept it.

## Facts you look up, decisions you ask

- **Facts** come from the context files, the rehearsal and `client status --json`: the steps the
  page takes, its dialogs and delays, whether a session is running. Don't ask for them; state them,
  so the user can correct you. What you saw only in the DOM never becomes an expected announcement.
- **Decisions** are the user's, even where you could guess: what to test, what counts as correct and
  which actions are allowed.

## Topics

- **Workflow**: the exact start state and end goal ("add item to cart, reach confirmation").
  Which steps, in which order? Happy path only, or also errors (empty required field, invalid input)?
- **Screen reader**: NVDA or JAWS (the bridge doesn't say, so ask), version, program language
  (which decides its words), voice language, verbosity, desktop or laptop keyboard layout
  ([the screen reader's setup](../../references/screen-reader-phrasing.md#the-screen-readers-setup)). Wording depends on these, so assertions should match
  meaning (`--regex` or `--normalize`), not exact strings.
- **UI language**: the language the page shows, if it can switch. It is not the screen reader's
  program language, and the report records both.
- **Getting around**: for each step that moves to something, the route an experienced user would
  take: a heading or its level, a landmark, the table and table navigation, find, an element list
  ([moves](../../references/screen-reader-keys.md#moves)). Propose it from the visible page and let the
  user confirm. Ask whether the way by `Tab` matters too, for people new to screen readers or a form,
  and plan both where it does.
- **Errors**: after a rejected form, where does focus go, and how should someone find each error if it
  doesn't?
- **Outcomes**: what happens at each important step, and which change must nobody miss? Where does someone
  continue when several places make sense? Don't ask what should be announced: derive it
  ([judging](../../references/judging.md#from-outcome-to-announcement)). Is a wording or an announcement mandatory, for
  example by a spec?
- **Done criteria and scope**: what counts as a failure? Which areas are out of scope?
