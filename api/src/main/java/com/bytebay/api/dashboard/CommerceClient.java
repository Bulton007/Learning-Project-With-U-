package com.bytebay.api.dashboard;

import org.springframework.context.annotation.Profile;

import com.bytebay.api.ServiceHttp;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;

@Profile("!identity")
@Component
final class CommerceClient {
    private final RestClient catalog;
    private final RestClient inventory;
    private final RestClient orders;

    CommerceClient(Environment env) {
        if (env.acceptsProfiles(Profiles.of("gateway"))) {
            catalog = service(env, "CATALOG", 8092);
            inventory = service(env, "INVENTORY", 8091);
            orders = service(env, "ORDERS", 8093);
        } else {
            // Existing native installations can still run the two-process stack.
            catalog = inventory = orders = ServiceHttp.client(
                "http://127.0.0.1:" + env.getRequiredProperty("bytebay.commerce.port"),
                env.getRequiredProperty("bytebay.commerce.secret"));
        }
    }

    private RestClient service(Environment env, String name, int port) {
        return ServiceHttp.client(env.getProperty(name + "_URL", "http://127.0.0.1:" + port),
            env.getRequiredProperty(name + "_SECRET"));
    }

    private RestClient route(String path) {
        return switch (path) {
            case "/internal/catalog", "/internal/catalog-options", "/internal/shopping-list",
                 "/internal/shopping-item", "/internal/saved-items" -> catalog;
            case "/internal/customer-insights", "/internal/customer-notices", "/internal/orders", "/internal/seller-orders", "/internal/seller-order-action",
                 "/internal/return-lines", "/internal/request-return", "/internal/return-queue", "/internal/process-return",
                 "/internal/delivery-window", "/internal/checkout", "/internal/delivery", "/internal/payments", "/internal/payment-check" -> orders;
            case "/internal/stock-insights", "/internal/stock-notices", "/internal/inventory", "/internal/administration", "/internal/command",
                 "/internal/stock-summary", "/internal/incoming" -> inventory;
            default -> throw new IllegalArgumentException("Unknown service operation");
        };
    }

    void ready() {
        for (var service : java.util.List.of(catalog, inventory, orders)) {
            service.post().uri("/internal/ready").contentType(MediaType.APPLICATION_JSON)
                .body(java.util.Map.of()).retrieve().toBodilessEntity();
        }
    }

    String exchange(String endpoint, Object payload) {
        try {
            return route(endpoint).post().uri(endpoint).contentType(MediaType.APPLICATION_JSON)
                .body(payload).retrieve().body(String.class);
        } catch (RestClientResponseException ex) {
            throw new ResponseStatusException(switch (ex.getStatusCode().value()) {
                case 400 -> HttpStatus.BAD_REQUEST;
                case 403 -> HttpStatus.FORBIDDEN;
                case 409 -> HttpStatus.CONFLICT;
                case 413 -> HttpStatus.PAYLOAD_TOO_LARGE;
                default -> HttpStatus.SERVICE_UNAVAILABLE;
            });
        } catch (RestClientException ex) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        }
    }
}
