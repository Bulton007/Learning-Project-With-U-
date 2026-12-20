# Spring Boot API

The planned public entry point for the web, admin and Flutter clients.
Keep the HTTP contract in `contracts/openapi`, inbound webhook schemas in
`contracts/webhooks` and partner WSDL files in `contracts/soap`.

Use `src/main/java/com/bytebay/api` for transport adapters and authorization, with
matching integration tests in `src/test/java`. An authenticated customer must only
read their own dashboard. Staff actions require separate permissions. Keep partner
credentials on the server. No endpoints or credentials ship with this scaffold.
