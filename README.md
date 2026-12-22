# ByteBay

A PC and accessories store with separate customer and staff apps. The project includes
a customer storefront and two React dashboards with light and dark themes and a [SQL Server database](backend/services/commerce/db/).
The [Spring Boot API](api/) supports registration, sign-in, protected reads and seller-scoped stock changes.

## Start locally

Start Docker Desktop in Linux container mode on an x86-64 computer. Use Node.js
24 or a compatible newer version. Stop old Vite or API terminals with Ctrl+C.
In PowerShell at the repository root, run

```powershell
npm ci
npm run dev
```

Review the SQL Server Developer license when prompted. Docker runs SQL Server,
Redis and five application services. The launcher applies migrations and waits
for the gateway to reach all four private services before starting both UIs.
The first build downloads the images and Java dependencies.

- [Storefront](http://127.0.0.1:5173/shop) and [sign-up](http://127.0.0.1:5173/register)
- [Staff sign-in](http://127.0.0.1:5174/login) requires a [seller assignment](admin/README.md) for inventory access.
- Press Ctrl+C to stop the UIs, then run `npm run dev:stop` to stop containers and preserve your data.

If Vite is already running and reports `ECONNREFUSED 127.0.0.1:8090`, run
`npm run dev:up` in another terminal and refresh after the API is ready.
See the [local setup guide](docker/README.md) for troubleshooting and the
[service map](backend/README.md) for process and database boundaries.

## Verify your account

The standard launcher applies migration 018 and starts a local [test inbox](http://127.0.0.1:8025).
Sign in and choose **Send email code**. Enter the eight digits from the inbox.
Existing accounts also verify once after upgrading. To reset a password choose
**Forgot password?** at sign-in. Local email stays on the development machine.

Staff also pair an authenticator app on the admin site. Save the one-time
recovery key privately. Use **Use recovery key** if you lose your phone.
A password reset closes existing sessions and keeps the authenticator enabled.
See [account security](api/README.md#account-security) for live mail setup and recovery.

## Flutter app

Open [mobile/bytebay](mobile/bytebay/) in Android Studio. On Windows,
double-click [build-apk.cmd](mobile/build-apk.cmd) to build the release APK
and open its folder. See the [Android preview guide](mobile/README.md) for
the downloadable package, offline catalog and live connection settings.

## Checkout

Use the [shop](http://127.0.0.1:5173/shop) to add available items, sign in and
check out. Cash on delivery and [direct Bakong KHQR](docker/BAKONG.md)
reserve inventory at checkout. KHQR requires merchant configuration.
Customers can reopen payments in Transaction history. Managers can verify
seller payments in admin. See [checkout configuration](api/README.md#checkout)
for delivery fees and limits.

## Delivery windows

Run the standard launcher to apply migration 016. After checkout, open an order
from My dashboard on the web or Orders in Flutter. Select **Request delivery time**
under a store. For Bakong orders the payment must be verified first.

Each store can ship separately. Choose one of the next 30 days in Cambodia time
and a morning (08:00–12:00), afternoon (12:00–17:00) or evening (17:00–20:00)
window. A pending request leaves the previous confirmed time in place. These
are scheduling preferences without courier capacity checks.

In admin, managers and fulfillment staff can open **Orders → Time requested**
to confirm a request or set another time. Customers receive an in-app update
when a time is confirmed. Dispatch closes unanswered requests. Confirmed times
stay visible with tracking. Schedule changes never alter stock or payment amounts.

## Item returns and refund records

Restart the standard launcher to apply migration 017 and run the updated services together.
In a connected web or Flutter account, open a delivered, paid shipment under Orders
and select **Return item**. Choose a quantity and describe the problem. The estimate
uses the original item price in KHR and excludes delivery. Arrange handoff with the
seller separately. Offline preview has no live orders.

In admin, open **Orders → Item returns**. Filter by stage or search by order reference
or SKU. Fulfillment staff and managers can receive goods into inspection hold.
Managers can decline a request with a customer-visible reply, or inspect received
units and release them for sale or keep them on hold for manual disposition.
A shipment with an active or completed item return cannot also use the whole-shipment flow.

For a live order, pay the customer separately before recording the exact merchandise
amount and a unique payout reference. ByteBay records the refund without initiating
or verifying the payout. Never pay out a sandbox order. Payment history keeps the
original charge and shows recorded refunds and net amounts. Spending adjusts on the
original order date. No automatic return deadline is configured.

## Dashboards and notifications

On the web,
open My dashboard and choose Spending. In [Flutter](mobile/README.md), open Orders and select
My dashboard or the bell. Pick a 7 or 30 day period and select any day for
its total. Spending groups currently paid orders by order date in Cambodia
and excludes Bakong sandbox transactions. Closed includes failed, voided and
refunded payments. The scan animation has no effect on payment verification.

In admin, select Stock, a warehouse and Movement history to compare receipts and dispatches.
Stock overview shows the current count of stock positions in each state.
Stock alerts cover all accessible locations for the selected seller, including
deliveries due within seven days and overdue shipments. The in-app feed tracks
new order transitions from migration 015 onward. Read status is per account.

## Database

See the [relationship diagram, stock rules and migrations](backend/services/commerce/db/).
For local development, follow the [Docker instructions](docker/README.md).
Database checks use their own temporary database. They do not require starting the dashboards.

## Project map

| Directory | Responsibility | Current state |
| --- | --- | --- |
| [shared](shared/) | React account and dashboard components | Sessions, protected reads and dialogs |
| [admin](admin/) | React, JavaScript and Tailwind CSS for staff | Inventory, purchasing, order fulfillment and COD reconciliation |
| [web](web/) | React, JavaScript and Tailwind CSS for shoppers | Search, filters, product details, wishlist, cart, COD checkout, tracking and cancellation |
| [mobile](mobile/) | Flutter for Android and iOS | Storefront, 3D Studio, checkout, orders and dashboards |
| [api](api/) | Spring Boot | Gateway, identity and external contracts |
| [backend](backend/) | Node.js services | Catalog, inventory, orders and SQL Server migrations |
| [docker](docker/) | Local containers and Nginx | Five application services, SQL Server, Redis and optional static UIs |
| [pipeline](pipeline/) | Tests and build checks | Dashboard, API, SQL Server and Redis checks |

## Next development steps

1. Add courier integrations and capacity limits for delivery windows.
