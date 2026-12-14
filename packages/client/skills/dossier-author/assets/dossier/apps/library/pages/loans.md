---
path: /account/loans
---

# My loans

Members check when a book is due and extend it. Most visits end after reading the table.

## Structure

- **Page title:** "My loans – Library".
- **Headings:**
  - "My loans", level 1
    - "Current loans", level 2, above the table
- **Regions:** the library's top bar with its navigation, then the main content with the search field
  and the table.
- **Skip link:** none; the main content starts with the heading "My loans".
- **Table "Current loans":** the columns "Title", "Due" and "Action". The title names the row.
- **Where workflows start:** extending starts at the heading "Current loans".

## Controls

- A field "Search my loans". The table filters while typing, without a button.
- The table "Current loans". An overdue loan shows a red clock in its "Due" cell: it means "overdue",
  and nobody must miss it. Locator of the clock: `[data-testid="loan-overdue"]`.
- In each row a button "Extend". The person can tell which book each "Extend" belongs to, by `Tab` and
  by table navigation.

## Changes

- Filtering: the number of results above the table changes, for example "2 loans".
- Extending: "Extended until" with the new date appears in the row. Nobody must miss it: it is the only
  confirmation.

## Known and accepted

- A loan can be extended twice. After that the button is disabled; the reason is shown next to it.
