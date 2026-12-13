# JAWS, German

**Order.** As English JAWS ([jaws-en](jaws-en.md)): on focus name, role, states, value, description,
then a help text; in browse mode a container's start and end are presses of their own, a heading
says its level first ("Überschrift Ebene 2 Listen"), quick navigation last. A hyphen is a pause:
"E-Mail" comes as «E  Mail». The voice reads "Google" as «Gugel».

**After loading a page** JAWS reads a summary, not the page: "Seite hat 1 Rahmen, 9 Regionen, 12
Überschriften und 5 Links", "Auf dieser Seite befinden sich 8 Blickfang Hervorhebungen."
`Insert+T`: "Titel ist", "<title> Gugel Chrome".

**Not the page:**
- The page title (sometimes with "Gugel Chrome") before a focus announcement.
- The key pressed: "Eingabe", "Leertaste", "Escape", a typed letter; deleting a space: "leerzeichen".
- Help texts after a focus move: "Drücken Sie EINGABE zum Aktivieren.", "Geben Sie Text ein.", "Sie
  Aktivieren mit der Leertaste.", "Drücken Sie die Leertaste, um zwischen den Zuständen dieser
  Option zu wechseln.", "Zum Ändern der Auswahl verwenden Sie die Pfeiltasten.", "Die Auswahl ändern
  Sie mit den Pfeiltasten.", "Zu einem Eintrag gelangen Sie mit den Pfeiltasten.", "Sie erhöhen oder
  verringern den Wert mit den Pfeiltasten.", "Sie legen den Wert entweder mit den Pfeiltasten oder
  durch Eingabe des Wertes fest.", "Verwenden Sie die Lesetasten zum Lesen des Textes.", "Drücken Sie
  LEERTASTE zum Aktivieren des Menüs, dann navigieren Sie mit den Pfeiltasten."
- Mode changes: "Virtueller PC Cursor".

**Past the last match** of a quick navigation key: "Springe nach oben", then the first match again.
A walk never hears an end message: end it at a known name or a count.

## Containers

| Element | Says |
|---|---|
| `header` | Banner (`r`); arrow down: nothing |
| `nav` named "Haupt" | Haupt Navigation Region |
| `main` | Haupt Region |
| `aside` named "Seitenleiste" | Seitenleiste Ergänzung (`r`); arrow down: nothing |
| `search` | Suche Region |
| `footer` | Inhaltsangabe (`r`) |
| `form` named "Testformular" | Testformular Formular (`Tab`: Testformular Formular Region) |
| `section` named "Bereich Listen" | Bereich Listen Region |
| `fieldset` | Legende Optionsgruppe Gruppe |
| `blockquote` | Zitatblock |
| `iframe` titled "Rahmentitel" | arrow down: the content, then the title |
| Tab list | Gruppe Testregisterkarten Start … Gruppe Testregisterkarten Ende |
| Tab panel | Registerbereich Erste Registerkarte Start … Registerbereich Ende |
| Leaving | Listenende, Tabellenende, Zitatblock Ende, Haupt Navigation Region Ende, Haupt Region Ende, Bereich Listen Region Ende; a nested list: Listenende Verschachtelung 1 |

## Content

| Element | Says |
|---|---|
| List of 3 | Liste mit 3 Einträgen (1: Liste mit 1 Einträgen) |
| Nested list | Liste mit 1 Einträgen Verschachtelung 1 |
| Item | aufzählungszeichen; nested: rundes hohles Aufzählungszeichen; ordered: "1." before the text |
| Description list | Definitionsliste mit 1 Einträgen |
| Table, 3 rows, 2 columns | Tabelle mit 2 Spalten und 3 Reihen |
| Caption | the caption alone |
| Cell | arrow down: the cell text alone; `t`: "Spalte 1, Reihe 1" before it |
| Heading | Überschrift Ebene 2 |
| Link | Link |
| `aria-current="page"` | Aktuelle Seite |
| Link to the same page | Link dieser Seite |
| Image | Grafik |
| `alt=""` | leer, on a line of its own |
| `figure` | nothing |
| `hr` | Aufteiler |
| `mark`, `del`, `ins` | Hervorheben … beende Hervorheben; Durchgestrichen Löschung … beende Durchgestrichen Löschung; Einfügung … |
| Text in another `lang` | the text, no announcement |

## Controls

| Element | Says |
|---|---|
| Button | Schalter |
| Disabled button | nothing: skipped by `b`, `f` and `Tab` |
| `aria-pressed` | Umschalter, Nicht gedrückt / gedrückt |
| `role="switch"` | Umschalter, Aus / An |
| `aria-expanded` | reduziert / erweitert |
| Menu button | Menü Schalter, reduziert |
| `summary` | Schalter reduziert |
| Checkbox | Kontrollfeld, nicht aktiviert / aktiviert / teilweise aktiviert |
| Radio button | Auswahlschalter, aktiviert / nicht aktiviert, 1 von 2 |
| Text field | Eingabefeld; empty: leer |
| `required` | erforderlich |
| `aria-invalid` | ungültiger Eintrag |
| Password | Eingabefeld für Passwörter |
| `readonly` | Nur Lesen Eingabefeld |
| `textarea` | Eingabefeld |
| `type="number"` | Drehfeld, 4 |
| `select` | Ausklappliste, reduziert |
| `select size="3"` | Listeneintrag |
| Range | Links rechts Schieber, 5, min 0 max 10 |
| `progressbar` | 40 Fortschrittsanzeige |
| `meter` | 7 Füllbalken |
| Tab | Registerkarte, gewählt, 1 von 2 |
| Modal `dialog` | Dialogtitel Modal Dialogfeld, then its text |
| `Insert+Tab` | the focus announcement, nothing added |

## Changes

| Change | Says |
|---|---|
| A state after `Space` or `Enter` | the key, then the new state: aktiviert, nicht aktiviert, An, erweitert, reduziert; a toggle button: "Umschalter, gedrückt, Umschaltfläche" (role, state, name) |
| Menu button opened | erweitert |
| Radio, list box, tab after an arrow | the new option, its state (radio, tab) and position ("Option B Auswahlschalter aktiviert, 2 von 2") |
| `select` after an arrow | the new option alone |
| Slider, spin button after an arrow | the new value ("6") |
| `role="status"`, `role="alert"` | the key, then the text alone |
| Form rejected, focus on the field | the description with the error first, then the field with "ungültiger Eintrag" and the description again |
