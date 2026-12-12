---
page: wcag-overview
read-only: true
---

# Hide the options and show them again

Someone who doesn't need the languages folds the top bar's options away. Start at the top of the page
with the options shown.

## Steps

1. Tab to the button "Hide Options". Expect its name, the role button and that it is expanded
   (source: visible UI).
2. Activate it. Expect "collapsed" at once, and focus still on the button (source: user).
3. Press Shift+Tab. Expect the link "Skip to Content", as the links between are hidden
   (source: visible UI).
4. Press Tab, then activate the button. Expect "expanded" at once, and focus still on the button
   (source: user).
5. Press Shift+Tab. Expect the link "All Translations" (source: visible UI).

If a step fails, still show the options again: the page remembers the choice.

## Pass criteria

It can be heard without looking around whether the options are hidden or shown, and hidden links are
not reached with Tab.
