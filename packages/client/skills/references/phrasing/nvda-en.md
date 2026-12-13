# NVDA, English

**Order.** On focus: name, role, states, description, value ("Email field, edit, required, Email
hint text, blank"), after the landmarks and form it entered ("main landmark", "Test form, form
landmark"). In browse mode: role before name ("heading, level 2, Lists"; "bullet, link, current
page, Current page link"), several short elements of one line in one press.

**After loading a page** NVDA reads the whole page (say all). `Insert+T`: "<title> - Google Chrome".

**Not the page:** "space" when typing a space or deleting one. Nothing else: NVDA has no help texts.

**Past the last match** of a quick navigation key: "no next heading", "no next link", "no next
landmark", "no next button", "no next list", "no next table", "no next graphic", "no next unvisited
link". Focus stays.

## Containers

| Element | Says |
|---|---|
| `header` | banner landmark |
| `nav` named "Main" | Main, navigation landmark |
| `main` | main landmark |
| `aside` named "Sidebar" | Sidebar, complementary landmark |
| `search` | search landmark |
| `footer` | content info landmark |
| `form` named "Test form" | Test form, form landmark (focus); Test form, form (browse mode) |
| `section` named "Lists region" | Lists region, region |
| `fieldset` | Radio group legend, grouping |
| `blockquote` | block quote |
| `iframe` titled "Frame title" | Frame title, frame |
| Leaving | out of list, out of table, out of region, out of form, out of grouping, out of frame, out of block quote, out of figure, out of caption, out of edit; nothing for a landmark |

## Content

| Element | Says |
|---|---|
| List of 3 | list, with 3 items |
| Item | bullet; nested: white bullet; ordered: "1." before the text |
| Description list of one pair | list, with 2 items |
| Table, 3 rows, 2 columns | table, with 3 rows and 2 columns |
| Caption | caption |
| Cell | row 2, Name, column 1, Apples (row, column header, column, text); across a row: Amount, column 2, 3 |
| Heading | heading, level 2 |
| Link | link |
| `aria-current="page"` | current page |
| Link to the same page | same page, link |
| Image | graphic |
| `alt=""` | nothing |
| `figure` | figure |
| `hr` | separator |
| `mark`, `del`, `ins` | highlighted … out of highlighted; deleted; inserted |
| Text in another `lang` | the text, no announcement |

## Controls

| Element | Says |
|---|---|
| Button | button |
| Disabled button | button, unavailable (`Tab` skips it) |
| `aria-pressed` | toggle button, not pressed / pressed |
| `role="switch"` | switch, off / on |
| `aria-expanded` | collapsed / expanded |
| Menu button | menu button, collapsed, sub Menu |
| `summary` | button, collapsed |
| Checkbox | check box, not checked / checked / half checked |
| Radio button | radio button, checked / not checked, 1 of 2 |
| Text field | edit; empty: blank |
| `required` | required |
| `aria-invalid` | invalid entry |
| Password | edit, protected |
| `readonly` | edit, read only |
| `textarea` | edit, multi line |
| `type="number"` | spin button, editable, 4 |
| `select` | combo box, collapsed, Option one |
| `select size="3"` | list, then "Item one, 1 of 2"; browse mode: list, clickable |
| Range | slider, 5 |
| `progressbar`, `meter` | progress bar, 40 |
| Tab list | tab control |
| Tab | tab, selected, 1 of 2 |
| Modal `dialog` | Dialog title, dialog, then its text |
| `Insert+Tab` | the focus announcement with "focused" after the role |

## Changes

| Change | Says |
|---|---|
| A state after `Space` or `Enter` | the new state alone: checked, not checked, on, pressed, expanded, collapsed |
| Menu button opened | expanded, menu |
| Radio, select, list box, tab after an arrow | the new option with its position ("Radio B, radio button, checked, 2 of 2") |
| Slider, spin button after an arrow | the new value ("6") |
| `role="status"`, `role="alert"` | the text alone |
| Form rejected, focus on the field | the field with "invalid entry" and its description, the error text included |
