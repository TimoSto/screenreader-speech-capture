---
path: /account/loans
---

# My loans

Members check when a book is due and extend it. Most visits end after reading the table.

**Page title:** "My loans – Library"

## Controls

- A field "Search my loans". The table filters while typing, without a button.
- A table "Current loans" with the columns "Title", "Due" and "Action". The title identifies the row.
  An overdue loan shows a red clock: it means "overdue", and nobody must miss it.
  Locator of the clock: `[data-testid="loan-overdue"]`.
- In each row a button "Extend". Its name should include the book's title.

## Changes

- Filtering: the number of results above the table changes, for example "2 loans".
- Extending: "Extended until" with the new date appears in the row. Nobody must miss it: it is the only
  confirmation.

## Known and accepted

- A loan can be extended twice. After that the button is disabled; the reason is shown next to it.
