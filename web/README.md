# Storefront

Follow the [local setup guide](../docker/README.md) and run `npm run dev`
from the root. Open the [shop](http://127.0.0.1:5173/). The same storefront is also at
`/shop`. Catalog browsing is public. An admin can create an active SKU, receive
stock and add an HTTPS image URL. Missing or broken images use a labeled
[reference thumbnail](../shared/catalog/README.md) from Wikimedia Commons or
bundled artwork; other products show an explicitly labeled category preview. The shop banner
restores the original layered Orbit 75 renderer with three color themes.
Drag or use the arrow keys to rotate; select **Lift keys** to expose the
switches, **Assemble** to put the keycaps back, and **Reset** to restore the
original angle. Idle motion can be paused and respects reduced-motion preferences.
A static poster is available if a canvas cannot be created.

A fresh database has no listings to display. Run the optional
`npm run db:seed-demo` in another terminal once the local database is ready,
then refresh. See the [demo store setup](../docker/README.md#optional-demo-store).
The web keeps a fallback visible while external images load, and attempts a
known Commons file redirect if its metadata lookup fails.
The page checks for changes on focus and every minute while visible.

Search by product name, SKU, brand or seller. Combine category, seller, brand,
availability and inclusive KHR price filters. Results contain up to 12 listings
per page. The details dialog loads specifications and current availability
from the selected seller.

## Accounts

Open [customer sign-in](http://localhost:5173/login) or
[registration](http://localhost:5173/register). Successful registration returns
to sign-in. An existing account keeps its original password.

When a guest signs in from the shop, the app returns to the selected product
or list. Confirm the action there. The wishlist and cart follow the account
across devices. Removing a product from one list leaves the other unchanged.

The cart uses current prices, grouped by seller. If a listing becomes inactive
or has too few available units, its entire line is excluded from the subtotal
until the customer reduces the quantity or removes it. Resolve every flagged
line before entering checkout.

## Payment options

Review the address, item prices, fee per seller and total before placing the
order. The 15-minute quote does not hold stock. Starting a new review replaces
the previous quote. If a price or quantity changes, review the cart again.

Configured [Bakong KHQR](../docker/BAKONG.md) checkouts show a dynamic code
and a verification screen. Save the code to import it into a banking app.
The demo preview when unconfigured cannot collect money. After a connection
failure retry the same order or open Transaction history on the dashboard.
Cash orders can be cancelled before dispatch. QR reservations follow the
bank verification and expiry rules.

## Dashboard

The dashboard reads the signed-in customer's orders and eight most recently
saved products. Filters apply to the entire order history before pagination
(25 orders per page). Tracking uses recorded fulfillment quantities. It does
not contact a courier. An order with a partially returned shipment can still
appear under Active while another line is open.

The dashboard includes a status donut and monthly order-value graph, based
on the latest 25 orders (or all orders when fewer exist). They remain independent
of the order-history filter and pagination. Values are original order totals,
including original delivery fees, before returns and cancellations—not net
spending. Order totals show original line prices and delivery fees. Saved products show
current prices and availability. New accounts start empty. The saved-build
preview was removed until builds have persistent storage.

## Reference image checks

Run the root JavaScript tests for resolver coverage. The existing commerce
browser suite tests the image components against controlled API responses.
To run the image browser check alone, start the built web preview and run
node pipeline/product-images-browser.mjs from the repository root. Set
CHROME_BIN for a local Chrome installation, or install Playwright Chromium.
With both built previews running on ports 4173 (web) and 4174 (admin),
run `node pipeline/dashboard-charts-browser.mjs` for controlled chart checks.
