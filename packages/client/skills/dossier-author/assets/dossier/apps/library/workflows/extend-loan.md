---
page: loans
---

# Extend a loan

A member wants to keep a book longer. Start signed in as the test member, with a loan that was not
extended yet.

## Steps

1. Load the page. Expect its title (source: visible UI).
2. Move to the table "Current loans". Expect its name and 3 columns (source: visible UI).
3. Move to the overdue loan. Expect the title, the date and that it is overdue (source: user).
4. Activate "Extend" in that row. Expect "Extended until" with the new date, and focus still on the
   button (source: spec "Loans", section 2).

## Pass criteria

The member can tell which loan is overdue, extend it with the keyboard alone, and hears the new date
without searching for it.
