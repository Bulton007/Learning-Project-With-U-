# Storefront

Start [Spring Boot](../api/README.md), run `npm run dev:web` from the repository
root and open [customer sign-in](http://localhost:5173/login) or
[registration](http://localhost:5173/register). Successful registration returns
to sign-in. An existing account keeps its original password.

The dashboard reads the signed-in customer's orders and eight most recently
saved products. Filters apply to the entire order history before pagination
(25 orders per page). Tracking uses recorded fulfillment quantities. It does
not contact a courier. An order with a partially returned shipment can still
appear under Active while another line is open.

Order totals show original line prices and delivery fees. Saved products show
current prices and availability. New accounts start empty. The saved-build
preview was removed until builds have persistent storage.
