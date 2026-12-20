# ByteBay

A PC and accessories store with separate customer and staff apps. The first milestone
includes two runnable React dashboards, both with light and dark themes. Their sample
data is isolated. No real customers, credentials, payments or inventory writes are involved.

## Start locally

Use Node.js 24 and npm. Run the following commands from the repository root.

```sh
npm ci
npm run check
npm run dev:web
```

Open [My dashboard](http://localhost:5173/dashboard). In a second terminal run
`npm run dev:admin` for the [inventory dashboard](http://localhost:5174/dashboard).
Both apps also open their dashboard at the root URL. Each app remembers its theme
on its own origin. Stop each development server with Ctrl+C.

## Project map

| Directory | Responsibility | Current state |
| --- | --- | --- |
| [admin](admin/) | React, JavaScript and Tailwind CSS for staff | Search and filter stock |
| [web](web/) | React, JavaScript and Tailwind CSS for shoppers | Orders, tracking, saved gear and PC build |
| [mobile](mobile/) | Flutter for Android and iOS | Source layout |
| [api](api/) | Spring Boot and external contracts | Source and test layout |
| [backend](backend/) | Node.js commerce and optional Django reports | Service layout |
| [docker](docker/) | Local containers and Nginx | Two frontend services |
| [pipeline](pipeline/) | Tests and build checks | Node tests and GitHub Actions configuration |

## Next development steps

1. Define customer and staff access, the inventory schema and the API contracts.
2. Implement stock receipts, reservations and dispatch with a transactional ledger.
3. Connect the dashboards to authenticated services, then add shopping and checkout.
4. Build the Flutter flows against the same contracts. Add partner integrations only
   after defining test credentials and failure handling.

The original empty `helloword.java` files remain outside the application source trees.
