# JAWS, English

**Order.** On focus: name, role, states, value, description ("Email field Edit Required blank Email
hint text"), then a help text. In browse mode (arrow down) a container's start and end are presses
of their own ("list of 3 items", the items, "list end"); a heading says its level first ("heading
level 2 Lists"), quick navigation last ("Lists heading level 2"). A hyphen is a pause: "E-Mail"
comes as «E  Mail».

**After loading a page** JAWS reads a summary, not the page: "Page has 1 frame, 9 Regions, 12
headings and 5 links", "There are 6 Smart Glance Highlights on this page." `Insert+T`: "Title is",
"<title> Google Chrome".

**Not the page:**
- The page title (sometimes with "Google Chrome") before a focus announcement.
- The key pressed: "Enter", "Space", "Escape", a typed letter.
- Help texts after a focus move: "To activate press Enter.", "Type in text.", "To check press Space
  Bar.", "To clear checkmark press Space Bar.", "To toggle the state press space Bar.", "To change
  the selection press Up or Down Arrow.", "To change the selection use the Arrow keys.", "To move to
  an item press the Arrow keys.", "To increase or decrease use the Arrow keys.", "To set the value
  use the Arrow keys or type the value.", "Use your reading keys to read the text.", "Press space to
  activate the menu, then navigate with arrow keys".
- Mode changes: "virtual PC Cursor", "use virtual PC cursor off / on".

**Past the last match** of a quick navigation key: "wrapping to top", then the first match again.
A walk never hears an end message: end it at a known name or a count.

## Containers

| Element | Says |
|---|---|
| `header` | banner (`r`); arrow down: nothing |
| `nav` named "Main" | Main navigation region |
| `main` | main region (`Tab` into it: Main Region) |
| `aside` named "Sidebar" | Sidebar complementary information (`r`); arrow down: nothing |
| `search` | search region (`Tab`: Search Region) |
| `footer` | content information (`r`; `Tab`: Content Info Region) |
| `form` named "Test form" | Test form Form (`Tab`: Test form Form Region) |
| `section` named "Lists region" | Lists region region |
| `fieldset` | Radio group legend group |
| `blockquote` | block quote |
| `iframe` titled "Frame title" | Frame title frame (`Tab`); arrow down: the content, then the title |
| Tab list | group start Test tabs … group end Test tabs |
| Tab panel | tab panel start First tab … tab panel end |
| Leaving | list end, table end, block quote end, Main navigation region end, main region end, Lists region region end; a nested list: list end nesting level 1 |

## Content

| Element | Says |
|---|---|
| List of 3 | list of 3 items (1: list of 1 items) |
| Nested list | list of 1 items nesting level 1 |
| Item | bullet; nested: white bullet; ordered: "1." before the text |
| Description list | definition list of 1 items |
| Table, 3 rows, 2 columns | table with 2 columns and 3 rows |
| Caption | the caption alone |
| Cell | arrow down: the cell text alone; `t`: "Column 1, Row 1" before it |
| Heading | heading level 2 |
| Link | Link |
| `aria-current="page"` | Current Page |
| Link to the same page | same page link |
| Image | Graphic |
| `alt=""` | blank, on a line of its own |
| `figure` | nothing |
| `hr` | separator |
| `mark`, `del`, `ins` | mark … end mark; strike through Deletion … end strike through Deletion; Insertion … end Insertion |
| Text in another `lang` | the text, no announcement |

## Controls

| Element | Says |
|---|---|
| Button | Button |
| Disabled button | nothing: skipped by `b`, `f` and `Tab` |
| `aria-pressed` | Toggle button, Not pressed / Pressed |
| `role="switch"` | Switch, Off / On |
| `aria-expanded` | collapsed / expanded |
| Menu button | button menu, collapsed |
| `summary` | Button collapsed |
| Checkbox | check box, not checked / checked / partially checked |
| Radio button | radio button, checked / not checked, 1 of 2 |
| Text field | Edit; empty: blank |
| `required` | Required |
| `aria-invalid` | invalid entry |
| Password | password edit |
| `readonly` | reed only edit (sic: JAWS's spelling for the voice) |
| `textarea` | edit |
| `type="number"` | edit spin box, 4 |
| `select` | Combo box, collapsed |
| `select size="3"` | List box; on `f`: list box item |
| Range | left right slider, 5, min 0 max 10 |
| `progressbar` | 40 Progress bar |
| `meter` | 7 Meter |
| Tab | Tab, selected, 1 of 2 |
| Modal `dialog` | Dialog title Modal dialog, then its text |
| `Insert+Tab` | the focus announcement, nothing added |

## Changes

| Change | Says |
|---|---|
| A state after `Space` or `Enter` | the key, then the new state: checked, not checked, On, expanded, collapsed; a toggle button: "Toggle button, Pressed, Toggle button" |
| Menu button opened | expanded |
| Radio, list box, tab after an arrow | the new option, its state (radio, tab) and position ("Radio B radio button checked, 2 of 2") |
| `select` after an arrow | the new option alone |
| Slider, spin button after an arrow | the new value ("6") |
| `role="status"`, `role="alert"` | the key, then the text alone |
| Form rejected, focus on the field | the field with "invalid entry" and its description, the error text included |
