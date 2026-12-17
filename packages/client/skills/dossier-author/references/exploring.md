# Exploring a page

Stay on the page, the workflows that start there and the [subpages](#subpages) the user chose; don't
crawl the app. The ground rules in `SKILL.md` say what counts as a change.

## Order

1. **Screenshot** (`browser_take_screenshot`, full page). Write down what a sighted person sees:
   title, regions, headings, controls with their visible labels, messages. This list is where names and
   outcomes come from, so make it before the tree colours it. If the page scrolls inside a region or a
   frame, the full-page shot shows only its first screen: take one shot per region (`target`).
2. **Tree** (`browser_snapshot`). Use it to complete the list: parts the screenshot cuts off or hides,
   closed menus, table columns, the kind of a control. Don't grade it. The structure is the exception:
   which headings there are, their levels, the regions and the table headers never come from the tree,
   because a wrong one there would become the expectation. Take them from the screenshot, a spec or
   the user. Inside an iframe, a selector
   enters the frame with `iframe-selector >> internal:control=enter-frame >> …`.
3. **Open what is closed**: menus, tabs, disclosures, dialogs, date pickers, "more" buttons. Look
   at each, then close it. A dialog has its own controls. A feature with a flow of its own (a tour,
   an edit mode, a wizard) gets its first screen only: ask whether it is in scope before you walk
   through it.
4. **Scroll and resize** if content loads late or the layout has a narrow form the user cares about.
5. **Reload after changing the view** (a folded section, a sort order, a filter, a closed notice). If
   the page remembers it, put it back, and write the start state into the page file: a test that
   begins in the last one's leftovers fails for no reason.

After each region or feature, tell the user in one line what you looked at and what comes next.

Screenshots stay on your side: none goes into the dossier folder. If a tool saved one there, move it
out.

## What to note per part

| Part | Note |
|---|---|
| Page title, heading | the title; each heading's text, the level its size and place suggest, what it introduces |
| Region | a bar, box or column that holds one kind of content (top bar, search, navigation, main content, sidebar, footer): what it holds |
| Skip link | its label and where it leads. It often shows only when focused, so ask the user whether there is one |
| Control | visible label, kind, start state, what it does |
| Field | label, required or not, hint, format, what a wrong value should say |
| List, table | caption or heading, columns, the column that names a row, sorting, paging, the empty state |
| Long list box, select, combobox | whether typing a first letter jumps to an entry |
| Dialog | its title, where focus should start, how it closes, where focus goes then |
| Change without a page load | what appears, where, and whether focus moves |
| Icon without text | what it seems to mean: ask for the name it should have; its test id, if it has one ([locators](../../references/dossier-format.md#page)). A tooltip is its visible name only if a screenshot shows it |
| Back button of the page or app | before you first go back, ask whether people and tests use it instead of the browser's Back; write the answer and what follows from it (where it leads, what the browser's Back does instead) into the page file |
| Outer layout, shared widget | whether a shared note covers it |

## Try it rather than read the code

What a click does, which error a wrong value gives and where focus lands afterwards decide most of a
workflow. Page scripts are a clue at best: they may be unreadable, and they don't show the result. So
on a test system, ask for the one action that shows it ("May I press 'Send invite' with the email
empty?"), do it, and look right away, as messages can disappear after seconds. Without that yes, and
always on production, ask the user what happens, and say in `questions.md` what nobody has seen.

## Subpages

A subpage belongs to this page: a detail view, a step, a tab with its own address, an entry below this
page in a side navigation. The app's general navigation, other sites, downloads and links that do
something ("Log out", "Delete") are not subpages.

- **Offer them by name** and suggest the few that matter for the workflows. If there are many, name the
  groups. Only the ones the user picks are described.
- **A picked page** gets its own file and goes through steps 3 to 5 like the first one.
- **A page a workflow passes through** gets a short file even if it wasn't picked: what it is for, its
  path and the controls the workflow uses. Tell the user. If it belongs to
  [another app](../../references/dossier-format.md#what-an-app-is), the file goes into that app's folder.
- **Every other link** is only mentioned on the page it is on.
- **One level at a time:** the subpages of a subpage are a new question.
- **One kind of page, one file:** for a page per record (each member, each order), open one, describe
  the kind and leave `path` out.

Pages have no parent in the dossier. The page that holds the link says where it leads.

## Ask about purpose, not about defects

Some things the screenshot can't tell. Ask what they are for:

| You see | Ask |
|---|---|
| An icon without text | what it does, and what it should be called |
| The same button in every row | how someone should know which row it belongs to |
| Text that looks clickable | whether it leads to another page or does something here |
| A message that appears, or a number that changes | whether someone would miss something important without it |

Ask these even if the tree already seems to have an answer, and don't quote the tree: "the pencil has
no name" is a finding, "what is the pencil for?" is a question about the page.
