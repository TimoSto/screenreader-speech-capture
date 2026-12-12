---
page: returns
read-only: true
---

# Find the return deadline for electronics

A customer wants to know how long they have to send headphones back, and whether the box is needed.
Start at the top of the page, without signing in.

## Steps

1. Load the page. Expect its title (source: spec).
2. Press Tab once. Expect the link "Skip to content"; activate it and expect focus or the reading
   position in the main content (source: shell note).
3. Press `h` until "Deadlines and refunds". Expect each heading's text and level on the way
   (source: visible UI).
4. Press `t` to reach the table. Expect its caption and size: 3 columns, and 5 rows with the header
   row (source: spec).
5. Move to the deadline for electronics. Expect "Electronics", "Return within" and "14 days"
   (source: visible UI).
6. Press `h` to "Questions and answers", then to "Do I need the original box?". Expect a button that
   is collapsed (source: spec).
7. Press Enter. Expect "expanded"; arrow down and expect the answer directly after the question
   (source: spec).
8. Open the language button. Expect "expanded" and a list of 4 links. Press Escape and expect the
   button again, collapsed (source: spec).

## Pass criteria

The deadline and the answer can be found with the keyboard and screen reader commands alone, the
table is understandable cell by cell, and every change of state is announced.
