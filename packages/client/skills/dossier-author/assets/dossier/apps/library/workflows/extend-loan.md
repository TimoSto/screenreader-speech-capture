---
page: loans
---

# Extend a loan

A member wants to keep a book longer. Start signed in as the test member, with a loan that was not
extended yet.

## Steps

1. Load the page. It is called "My loans" (source: visible UI).
2. Find the table "Current loans". It has 3 columns (source: visible UI).
3. Find the overdue loan. Its row shows the title, the date and that it is overdue (source: user).
4. Activate "Extend" in that row. "Extended until" with the new date appears, and the person can go on
   with the next row (source: spec "Loans", section 2).

## Pass criteria

The member can tell which loan is overdue, extend it with the keyboard alone, and learns the new date
without searching for it.
