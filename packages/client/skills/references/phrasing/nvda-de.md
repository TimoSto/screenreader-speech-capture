# NVDA, German

**Order.** The words of English NVDA's order ([nvda-en](nvda-en.md)), but NVDA's own words and the
page's text often arrive as **separate utterances, sometimes swapped**: focus on a toggle button gave
«Umschaltfläche» «Umschalter Nicht gedrückt»; one browse-mode line gave every role first, then every
name. Judge a step by *what* it says, not the order within it.

**After loading a page** NVDA reads the whole page (say all). `Insert+T`: "<title> - Google Chrome".

**Not the page:** "space" (English) when typing a space or deleting one.

**Past the last match** of a quick navigation key: "Keine weitere Überschrift", "Kein weiterer
Link", "Keine weitere Sprungmarke", "Kein weiterer Schalter", "Keine weitere Liste", "Keine weitere
Tabelle", "Keine weitere Grafik", "Kein weiterer unbesuchter Link". Focus stays.

## Containers

| Element | Says |
|---|---|
| `header` | Banner Sprungmarke |
| `nav` named "Haupt" | Haupt, Navigation Sprungmarke |
| `main` | Haupt Sprungmarke |
| `aside` named "Seitenleiste" | Seitenleiste, Ergänzung Sprungmarke |
| `search` | Suche Sprungmarke |
| `footer` | Inhaltsangabe Sprungmarke |
| `form` named "Testformular" | Testformular, Formular Sprungmarke (focus); Testformular, Formular (browse mode) |
| `section` named "Bereich Listen" | Bereich Listen, Region |
| `fieldset` | Gruppierung |
| `blockquote` | Zitatblock |
| `iframe` titled "Rahmentitel" | Rahmentitel, Rahmen |
| Leaving | Liste Ende, Tabelle Ende, Region Ende, Formular Ende, Gruppierung Ende, Rahmen Ende, Zitatblock Ende, Illustration Ende, Titel Ende, Eingabefeld Ende; nothing for a landmark |

## Content

| Element | Says |
|---|---|
| List of 3 | Liste, mit 3 Elementen (1: mit 1 Element) |
| Item | Aufzählungszeichen; nested: Weißes Aufzählungszeichen; ordered: "1." before the text |
| Description list of one pair | Liste, mit 2 Elementen |
| Table, 3 rows, 2 columns | Tabelle, mit 3 Zeilen und 2 Spalten |
| Caption | Titel |
| Cell | Zeile 2, Sorte, Spalte 1, Äpfel (row, column header, column, text) |
| Heading | Überschrift, Ebene 2 |
| Link | Link |
| `aria-current="page"` | Aktuelle Seite |
| Link to the same page | Selbe Seite, Link |
| Image | Grafik |
| `alt=""` | nothing |
| `figure` | Illustration |
| `hr` | Trennlinie |
| `mark`, `del`, `ins` | hervorgehoben … hervorgehoben Ende; gelöscht; eingefügt |
| Text in another `lang` | the text, no announcement |

## Controls

| Element | Says |
|---|---|
| Button | Schalter |
| Disabled button | Schalter, nicht verfügbar (`Tab` skips it) |
| `aria-pressed` | Umschalter, Nicht gedrückt / gedrückt |
| `role="switch"` | Schalter, ausgeschaltet / eingeschaltet |
| `aria-expanded` | eingeklappt / ausgeklappt |
| Menu button | Menü-Schaltfläche, eingeklappt, Untermenü |
| `summary` | Schalter, eingeklappt |
| Checkbox | Kontrollfeld, Nicht aktiviert / aktiviert / teilweise aktiviert |
| Radio button | Auswahlschalter, aktiviert / Nicht aktiviert, 1 von 2 |
| Text field | Eingabefeld; empty: Leer |
| `required` | erforderlich |
| `aria-invalid` | ungültiger Eintrag |
| Password | Eingabefeld, geschützt |
| `readonly` | Eingabefeld, schreibgeschützt |
| `textarea` | Eingabefeld, mehrzeilig |
| `type="number"` | Drehschalter, einstellbar, 4 |
| `select` | Kombinationsfeld, eingeklappt, Auswahl eins |
| `select size="3"` | Liste, then "Eintrag eins, 1 von 2"; browse mode: Liste, anklickbar |
| Range | Schieber, 5 |
| `progressbar`, `meter` | Fortschrittsbalken, 40 |
| Tab list | Registerkarte |
| Tab | Tab, ausgewählt, 1 von 2 |
| Modal `dialog` | Dialogtitel, Dialogfeld, then its text |
| `Insert+Tab` | the focus announcement with "hervorgehoben" after the role (the same word as `mark`) |

## Changes

| Change | Says |
|---|---|
| A state after `Space` or `Enter` | the new state alone: aktiviert, Nicht aktiviert, eingeschaltet, gedrückt, ausgeklappt, eingeklappt |
| Menu button opened | ausgeklappt, Menü |
| Radio, select, list box, tab after an arrow | the new option with its position ("Option B, Auswahlschalter, aktiviert, 2 von 2") |
| Slider, spin button after an arrow | the new value ("6") |
| `role="status"`, `role="alert"` | the text alone |
| Form rejected, focus on the field | the field with "ungültiger Eintrag" and its description, the error text included |
