# Screen reader phrasing

What NVDA and JAWS say for roles, states and containers, in English and German. Use it to write the
expected announcements of a plan and to read a transcript. Recorded in December 2026 in Chrome with
default verbosity, the desktop layout and each screen reader's default settings, on pages built for
this (`e2e/phrasing/` in the project's repository). Another version or verbosity can differ, so
check unexpected wording against a recording before you report it.

**The screen reader's program language decides its words**, not the voice and not the page's `lang`.
NVDA with a German voice but English interface still says "edit, required". So ask which interface
language is set (NVDA: General settings; JAWS: its program language), not only the voice.

Match meaning, not exact strings: use a regular expression with the variants from these tables
(`/required|erforderlich/`). The text of the page comes as written, the screen reader's own words
around it.

## Speech that is not the page

Don't judge these as page speech or count them as noise findings.

| | NVDA | JAWS (English) | JAWS (German) |
|---|---|---|---|
| Help after a focus move (tutor messages) | None | "To activate press Enter.", "Type in text.", "To check press Space Bar.", "To clear checkmark press Space Bar.", "To change the selection press Up or Down Arrow.", "Use your reading keys to read the text." | "Drücken Sie EINGABE zum Aktivieren.", "Geben Sie Text ein.", "Sie Aktivieren mit der Leertaste.", "Zum Ändern der Auswahl verwenden Sie die Pfeiltasten.", "Verwenden Sie die Lesetasten zum Lesen des Textes." |
| The key pressed | Only "space" when typing in a field (also in German) | "Enter", "Space", "Escape", typed letters | "Eingabe", "Leertaste", "Escape", typed letters |
| Before a focus announcement | The landmarks and form entered ("main landmark", "Test form, form landmark") | The page title, sometimes with "Google Chrome" | The same; the voice reads "Google" as "Gugel" |
| After loading a page | Reads the whole page (say all) | A summary: "Page has 1 frame, 9 Regions, 12 headings and 5 links", "There are 6 Smart Glance Highlights on this page." | "Seite hat 1 Rahmen, 9 Regionen, 12 Überschriften und 5 Links", "Auf dieser Seite befinden sich 8 Blickfang Hervorhebungen." |
| Read the title (`Insert+T`) | "<title> - Google Chrome" | "Title is", "<title> Google Chrome" | "Titel ist", … |

## Order and grouping

- **NVDA:** on focus, name before role and state ("Email field, edit, required, Email hint text,
  blank"); in browse mode, role before name ("heading, level 2, Lists"; "bullet, link, Current page
  link"). Several short elements on one line come in one press.
- **NVDA in German** (recorded with the socket voice): the screen reader's words and the page's text
  often come as separate utterances, sometimes the other way round («Umschaltfläche»
  «Umschalter Nicht gedrückt»; once all roles of a line before all names). Within one step, check
  *what* is said, not the order.
- **JAWS:** name, role, state ("Email field Edit Required"); in browse mode each container start and
  end is a press of its own ("list of 3 items", items, "list end"), and a heading's level comes
  first ("heading level 2 Lists"), with quick navigation last ("Lists heading level 2").
- **JAWS** reads a hyphen as a pause: "E-Mail" comes as «E  Mail».

## Landmarks and containers

| Element | NVDA English | JAWS English | NVDA German | JAWS German |
|---|---|---|---|---|
| `header` (banner) | banner landmark | banner | Banner Sprungmarke | Banner |
| `nav` named "Main" | Main, navigation landmark | Main navigation region | Haupt, Navigation Sprungmarke | Haupt Navigation Region |
| `main` | main landmark | main region | Haupt Sprungmarke | Haupt Region |
| `aside` named "Sidebar" | Sidebar, complementary landmark | Sidebar complementary information | Seitenleiste, Ergänzung Sprungmarke | Seitenleiste Ergänzung |
| `search` | search landmark | search region | Suche Sprungmarke | Suche Region |
| `footer` (content info) | content info landmark | content information | Inhaltsangabe Sprungmarke | Inhaltsangabe |
| `form` named "Test form" | Test form, form (on focus: form landmark) | Test form Form (on Tab: Form Region) | Testformular, Formular (Formular Sprungmarke) | Testformular Formular (Formular Region) |
| Named `section` | Lists region, region | Lists region region | Bereich Listen, Region | Bereich Listen Region |
| Leaving a landmark | Nothing | "main region end", "Lists region region end" | Nothing | "Haupt Region Ende" |
| Leaving a list, table, region, form, group | out of list, out of table, out of region, out of form, out of grouping | list end, table end, … region end; a form: nothing | Liste Ende, Tabelle Ende, Region Ende, Formular Ende, Gruppierung Ende | Listenende, Tabellenende, … Region Ende |
| Field group (`fieldset`) | Radio group legend, grouping | Radio group legend group | Gruppierung | Gruppe |
| Block quote | block quote … out of block quote | block quote … block quote end | Zitatblock … Zitatblock Ende | Zitatblock … Zitatblock Ende |
| `iframe` titled "Frame title" | Frame title, frame … out of frame | Frame title frame | Rahmentitel, Rahmen … Rahmen Ende | Rahmentitel |

## Lists, tables, headings, links, images

| Element | NVDA English | JAWS English | NVDA German | JAWS German |
|---|---|---|---|---|
| List of 3 | list with 3 items | list of 3 items | Liste mit 3 Elementen | Liste mit 3 Einträgen |
| Nested list of 1 | list with 1 item | list of 1 items nesting level 1 | Liste mit 1 Element | Liste mit 1 Einträgen Verschachtelung 1 |
| Item marker | bullet; nested: white bullet | bullet; white bullet | Aufzählungszeichen; Weißes Aufzählungszeichen | aufzählungszeichen; rundes hohles Aufzählungszeichen |
| Ordered item | 1. Numbered one | 1. Numbered one | 1. Nummer eins | 1. Nummer eins |
| Description list | list with 2 items | definition list of 1 items | Liste mit 2 Elementen | Definitionsliste mit 1 Einträgen |
| Table, 3 rows × 2 columns | table with 3 rows and 2 columns | table with 2 columns and 3 rows | Tabelle mit 3 Zeilen und 2 Spalten | Tabelle mit 2 Spalten und 3 Reihen |
| Caption | caption … out of caption | the caption alone | Titel … Titel Ende | the caption alone |
| A cell | row 2, Name, column 1, Apples (headers with it) | the cell text alone (arrow down); "Column 1, Row 1" on `t` | Zeile 2, Sorte, Spalte 1, Äpfel | the cell text; "Spalte 1, Reihe 1" on `t` |
| Heading level 2 | heading, level 2 | heading level 2 | Überschrift, Ebene 2 | Überschrift Ebene 2 |
| Link | link | Link | Link | Link |
| `aria-current="page"` | current page | Current Page | Aktuelle Seite | Aktuelle Seite |
| Link to `#…` on the page | same page, link | same page link | Selbe Seite, Link | Link dieser Seite |
| Image with alt | graphic | Graphic | Grafik | Grafik |
| Image with `alt=""` | Nothing | "blank" on its own line | Nothing | "leer" |
| `figure` | figure … out of figure | Nothing | Illustration … Illustration Ende | Nothing |
| `hr` | separator | separator | Trennlinie | Aufteiler |
| `mark` | highlighted … out of highlighted | mark … end mark | hervorgehoben … hervorgehoben Ende | Hervorheben … beende Hervorheben |
| `del` / `ins` | deleted / inserted | strike through Deletion … end strike through Deletion / Insertion … end Insertion | gelöscht / eingefügt | Durchgestrichen Löschung … / Einfügung … |

## Controls and states

| Element | NVDA English | JAWS English | NVDA German | JAWS German |
|---|---|---|---|---|
| Button | button | Button | Schalter | Schalter |
| Disabled button | button, unavailable | Skipped by `b` and `f`; `Tab` skips it in both | Schalter, nicht verfügbar | Skipped |
| Toggle button (`aria-pressed`) | toggle button, not pressed / pressed | Toggle button, Not pressed / Pressed | Umschalter, Nicht gedrückt / gedrückt | Umschalter, Nicht gedrückt / gedrückt |
| `role="switch"` | switch, off / on | Switch, Off / On | Schalter, ausgeschaltet / eingeschaltet | Umschalter, Aus / An |
| `aria-expanded` | collapsed / expanded | collapsed / expanded | eingeklappt / ausgeklappt | reduziert / erweitert |
| Menu button | menu button, collapsed, sub Menu | button menu, collapsed | Menü-Schaltfläche, eingeklappt, Untermenü | Menü Schalter, reduziert |
| `summary` | button, collapsed | Button collapsed | Schalter, eingeklappt | Schalter reduziert |
| Checkbox | check box, not checked / checked / half checked | check box, not checked / checked / partially checked | Kontrollfeld, Nicht aktiviert / aktiviert / teilweise aktiviert | Kontrollfeld, nicht aktiviert / aktiviert / teilweise aktiviert |
| Radio button | radio button, checked / not checked, 1 of 2 | radio button, checked / not checked, 1 of 2 | Auswahlschalter, aktiviert / Nicht aktiviert, 1 von 2 | Auswahlschalter, aktiviert / nicht aktiviert, 1 von 2 |
| Text field | edit | Edit | Eingabefeld | Eingabefeld |
| Empty field | blank | blank | Leer | leer |
| Required | required | Required | erforderlich | erforderlich |
| `aria-invalid` | invalid entry | invalid entry | ungültiger Eintrag | ungültiger Eintrag |
| Password | edit, protected | password edit | Eingabefeld, geschützt | Eingabefeld für Passwörter |
| Read-only | edit, read only | reed only edit (sic: the spelling sent to the voice) | Eingabefeld, schreibgeschützt | Nur Lesen Eingabefeld |
| `textarea` | edit, multi line | edit | Eingabefeld, mehrzeilig | Eingabefeld |
| `type="number"` | spin button, editable, 4 | edit spin box, 4 | Drehschalter, einstellbar | Drehfeld |
| `select` | combo box, collapsed, Option one | Combo box, collapsed | Kombinationsfeld, eingeklappt | Ausklappliste, reduziert |
| `select size="3"` | list (browse mode: list, clickable) | List box; on `f`: list box item | Liste (anklickbar) | Listeneintrag |
| Range input | slider, 5 | left right slider, 5, min 0 max 10 | Schieber, 5 | Links rechts Schieber, min 0 max 10 |
| `progressbar` | progress bar, 40 | 40 Progress bar | Fortschrittsbalken, 40 | 40 Fortschrittsanzeige |
| `meter` | progress bar, 7 | 7 Meter | Fortschrittsbalken, 7 | 7 Füllbalken |
| Tab list | tab control | group start … group end | Registerkarte | Gruppe … Start / Ende |
| Tab | tab, selected, 1 of 2 | Tab, selected, 1 of 2 | Tab, ausgewählt, 1 von 2 | Registerkarte, gewählt, 1 von 2 |
| Tab panel | Nothing | tab panel start First tab … tab panel end | Nothing | Registerbereich … Start / Ende |
| Modal `dialog` | Dialog title, dialog | Dialog title Modal dialog | Dialogtitel, Dialogfeld | Dialogtitel Modal Dialogfeld |
| Focused (`Insert+Tab`) | adds "focused" | Nothing added | adds "hervorgehoben" | Nothing added |

After a change, both say only the new state: "checked", "expanded", "pressed", "on" (NVDA German:
"aktiviert", "ausgeklappt", "gedrückt", "eingeschaltet"; JAWS German: "aktiviert", "erweitert",
"gedrückt", "An"). JAWS says the key first ("Space", "Leertaste"), and for a toggle button the name
again.

## Announcements

| What happened | NVDA | JAWS |
|---|---|---|
| `role="status"` and `role="alert"` fill | The text alone, no role word ("Saved successfully") | The same, after the key ("Enter") |
| A rejected form moves focus to the field | The field with "invalid entry" and its description, error text included | The same; German JAWS read the description once before the field too |
| A modal dialog opens | Title, "dialog", its text, then the focused button | Title, "Modal dialog", its text, then the button |
| Text in another `lang` | The text, no announcement | The same |

## Quick navigation past the last element

| | NVDA English | JAWS English | NVDA German | JAWS German |
|---|---|---|---|---|
| After the last match | "no next heading", "no next link", "no next landmark", "no next button" … | "wrapping to top", then the first one again | "Keine weitere Überschrift", "Kein weiterer Link", "Keine weitere Sprungmarke", "Kein weiterer Schalter" … | "Springe nach oben", then the first one |

A walk under JAWS never ends with "no next": stop it at a known name or a count, not at the end
message.
