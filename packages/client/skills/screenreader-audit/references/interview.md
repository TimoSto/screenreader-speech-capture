# Interview guide

`SKILL.md` says when the interview is done. Until then, keep asking.

## How to ask

- Ask in small batches (2-4 questions). Start with the decisions others depend on, and pick the next
  questions from the answers.
- Offer your best guess as the default, so the user can just confirm.
- A vague answer ("just test it") gets a follow-up.
- If the user doesn't know an expectation, propose one from the visible UI or the specs and ask them
  to accept it.

## Facts you look up, decisions you ask

- **Facts** come from the context files, the rehearsal and `client status --json`: the steps the
  page takes, its dialogs and delays, whether a session is running. Don't ask for them; state them,
  so the user can correct you. What you saw only in the DOM never becomes an expected announcement.
- **Decisions** are the user's, even where you could guess: what to test, what counts as correct and
  which actions are allowed.

## Topics

- **Workflow**: the exact start state and end goal ("add item to cart, reach confirmation").
  Which steps, in which order? Happy path only, or also errors (empty required field, invalid input)?
- **Screen reader**: NVDA or JAWS (the bridge doesn't say, so ask), version, speech language,
  verbosity, desktop or laptop keyboard layout. Wording depends on these, so assertions should match
  meaning (`--regex` or `--normalize`), not exact strings.
- **Navigation style**: sequential Tab/keyboard flow, screen reader browse mode (headings/landmarks/
  forms), or both?
- **Expectations**: what should be announced at each important step (names, roles, states, error
  messages, live-region updates, page title on load)? Which wordings are mandatory, which are flexible?
- **Done criteria and scope**: what counts as a failure? Which areas are out of scope?
