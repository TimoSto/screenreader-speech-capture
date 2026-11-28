# Interview topics

Ask in small batches (2-4 questions), pick the next questions from the previous answers, and offer
your best guess as the default so the user can just confirm. Skip questions that are already
answered (context files, step 1, the rehearsal), but state your assumption. Cover:

- **Workflow**: the exact start state and end goal ("add item to cart, reach confirmation").
  Which steps, in which order? Happy path only, or also errors (empty required field, invalid input)?
- **Screen reader**: NVDA or JAWS (the bridge doesn't say, so ask), version, language, verbosity,
  desktop or laptop keyboard layout. Wording depends on these, so assertions should match meaning
  (`--regex` or `--normalize`), not exact strings.
- **Navigation style**: sequential Tab/keyboard flow, screen reader browse mode (headings/landmarks/
  forms), or both?
- **Expectations**: what should be announced at each important step (names, roles, states, error
  messages, live-region updates, page title on load)? Which wordings are mandatory, which are flexible?
- **Done criteria and scope**: what counts as a failure? Which areas are out of scope?
