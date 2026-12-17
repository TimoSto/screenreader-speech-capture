---
page: cart
notes: [date-picker]
---

# Order with a delivery date

Start with one product in the cart.

## Setup and reset

- **Needs:** one product in the cart, and no other (source: user).
- **Set up:** empty the cart with "Remove", then add any product on its own page (source: visible UI).
- **Reset:** not needed, the test system deletes all orders every night (source: user).

## Steps

1. Go to the quantity field of the product. It shows 1, and it is clear which product it belongs to
   (source: visible UI).
2. Go to the delivery date and choose a day. See the date picker note.
3. Activate "Place order". The confirmation "Order placed" appears on the same page (source: spec).
   Nobody must miss it: there is no other sign that the order went through.

## Pass criteria

The order can be placed with the keyboard alone, and the customer knows that it went through.
