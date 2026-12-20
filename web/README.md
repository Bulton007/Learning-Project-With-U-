# Storefront

Start [Spring Boot](../api/README.md), run `npm run dev:web` from the repository
root and open [customer sign-in](http://localhost:5173/login) or
[registration](http://localhost:5173/register). Successful registration returns
to sign-in. An existing account keeps its original password.

The dashboard shows the signed-in display name. Orders, saved products and the
saved PC build still use fixtures. Signing out revokes this browser session.
The two React applications share [account screens](../shared/auth/).
