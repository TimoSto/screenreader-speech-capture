---
path: /help/returns
---

# Returns and warranty

A long help page: how to send a product back and what the warranty covers. It needs no sign-in and
changes no data. It sits in the [company shell](../../../shared/shell.md); this file describes only
what the shop adds inside it.

**Page title:** "Returns and warranty – Shop help"

## Above the content

- The shell's banner and "Apps" navigation, with its "Skip to content" link first.
- A language button "Language: English". It is a disclosure, not a menu: collapsed or expanded, then
  a list of 4 links (Deutsch, Français, Polski, Español). Each link is in its own language. Escape
  closes it and returns focus to the button.
- A search field "Search help" with a button "Search".

## Landmarks

| Landmark | Name | Holds |
|---|---|---|
| navigation | "Help topics" | the sidebar |
| navigation | "Breadcrumb" | Shop › Help › Returns and warranty |
| main | | the article |
| navigation | "On this page" | the table of contents |
| contentinfo | | the footer |

## Sidebar "Help topics"

About 15 links in a nested list. Two entries are groups with a button that shows their pages:

- "Orders" (collapsed): 5 pages.
- "Returns and warranty" (expanded, as this page is in it): 4 pages. The link to this page is
  announced as the current page.

## Breadcrumb

Three items. "Shop" and "Help" are links, the last item is the current page and not a link. The "›"
between them is not read.

## Table of contents "On this page"

8 links to headings of the article. Activating one moves focus, or at least the reading position, to
that heading, so the next arrow key reads its section.

## Article

Headings, in order. A screen reader user should be able to move through them with `h` and get this
outline, with no level skipped:

1. Returns and warranty
   2. Summary
   2. Sending a product back
      3. Before you start
      3. Print the label
      3. Drop-off points
   2. Deadlines and refunds
   2. What can't be returned
   2. Warranty
      3. What it covers
      3. How to claim
   2. Questions and answers
   2. Translations
   2. Was this page helpful?

- **Sending a product back:** a numbered list of 4 steps. Its length and each number are announced.
- **Deadlines and refunds:** a table with the caption "Return deadlines", the column headers
  "Product group", "Return within" and "Refund after" and 4 rows. The product group is the row
  header, so moving down a column names the group.

  | Product group | Return within | Refund after |
  |---|---|---|
  | Clothing and shoes | 30 days | 5 working days |
  | Electronics | 14 days | 10 working days |
  | Furniture | 14 days | 14 working days |
  | Sale items | 14 days | 10 working days |

- **Questions and answers:** 6 questions, each a heading of level 3 that is also a button, collapsed
  at first. Expanded or collapsed is announced, and the answer follows the question in reading order.
- **Links:** about 25 in the article. Links that open a new tab say so in their name. PDF links name
  the type and size, for example "Return form (PDF, 80 KB)". No two links with the same name lead to
  different places.
- **Images:** the drawing of how to fold the label has a text alternative. The icons beside the
  steps are decorative and not announced.

## "Was this page helpful?"

A group of two buttons, "Yes" and "No". Either one replaces them with "Thank you for your feedback",
which is announced without moving focus. "No" also shows an optional field "What was missing?" and a
button "Send". **Don't send it:** it reaches the support team.

## Footer

About 12 links in three lists, each under a heading of level 2, then the company's address.

## Known and accepted

- The sidebar is read before the article. "Skip to content" goes past it.
- The language button says "Language: English" in English on every translation.
