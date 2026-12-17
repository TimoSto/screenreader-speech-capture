---
page: loans
---

# Extend a loan

A member wants to keep a book longer. Start signed in as the test member, with a loan that was not
extended yet, on the freshly loaded page.

## Setup and reset

- **Needs:** a loan that was not extended yet. The test member has three every morning (source: user).
- **Reset:** nobody can take an extension back, but the test system is reset every night. So the workflow can
  run three times a day (source: user).

## Steps

1. Load the page. It is called "My loans" (source: visible UI).
2. Jump to the heading "Current loans" (route: heading level 2). The table "Current loans" follows, with
   3 columns (source: visible UI).
3. Move into the table and down the "Due" column to the overdue loan (route: table navigation down
   the column). On each row the person learns the due date, whether the loan is overdue and, from the
   row's title, which book it is (source: user).
4. Move along the row to "Extend" and activate it (route: table navigation along the row; Tab route:
   next control from the field "Search my loans"). "Extended until" with the new date appears in the row, and the person can tell
   which book it belongs to (source: spec "Loans", section 2). Nobody must miss it: it is the only
   confirmation.
5. Go on to the next loan. The person is still in the table at the same row, not back at the top of the
   page (route: table navigation down the column) (source: user).

## Pass criteria

From the top of the page, the member reaches the loans table in a few moves, can tell which loan is
overdue while moving through the rows, extends it with the keyboard alone, learns the new date without
searching for it, and stays in the table.
