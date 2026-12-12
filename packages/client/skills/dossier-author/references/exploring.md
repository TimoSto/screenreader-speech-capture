# Exploring a page

Stay on the page and the workflows that start there; don't crawl the app. The ground rules in
`SKILL.md` say what counts as a change.

## Order

1. **Screenshot** (`browser_take_screenshot`, full page). Write down what a sighted person sees:
   title, regions, headings, controls with their visible labels, messages. This list is where
   expectations come from, so make it before the tree colours it.
2. **Tree** (`browser_snapshot`). Use it to complete the list: parts the screenshot cuts off or hides,
   closed menus, table columns, the kind of a control. Don't grade it.
3. **Open what is closed**: menus, tabs, disclosures, dialogs, date pickers, "more" buttons. Look
   at each, then close it. A dialog has its own controls.
4. **Scroll and resize** if content loads late or the layout has a narrow form the user cares about.

Screenshots stay on your side: none goes into the dossier folder. If a tool saved one there, move it
out.

## What to note per part

| Part | Note |
|---|---|
| Control | visible label, kind, start state, what it does |
| Field | label, required or not, hint, format, what a wrong value should say |
| List, table | caption or heading, columns, what identifies a row, sorting, paging, the empty state |
| Dialog | its title, where focus should start, how it closes, where focus goes then |
| Change without a page load | what appears, where, and whether focus moves |
| Icon without text | what it seems to mean: ask for the name it should have; its test id, if it has one ([locators](dossier-format.md#page)) |
| Outer layout, shared widget | whether a shared note covers it |

## Try it rather than read the code

What a click does, which error a wrong value gives and where focus lands afterwards decide most of a
workflow. Page scripts are a clue at best: they may be unreadable, and they don't show the result. So
on a test system, ask for the one action that shows it ("May I press 'Send invite' with the email
empty?"), do it, and look right away, as messages can disappear after seconds. Without that yes, and
always on production, ask the user what happens, and say in `questions.md` what nobody has seen.

## Ask about purpose, not about defects

Some things the screenshot can't tell. Ask what they are for; the answer gives you the expectation:

| You see | Ask |
|---|---|
| An icon without text | what it does, and what it should be called |
| The same button in every row | how someone should know which row it belongs to |
| Text that looks clickable | whether it leads to another page or does something here |
| A message that appears, or a number that changes | whether it must be announced at once |

Ask these even if the tree already seems to have an answer, and don't quote the tree: "the pencil has
no name" is a finding, "what is the pencil for?" is a question about the page.
