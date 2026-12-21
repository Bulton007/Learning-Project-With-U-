package com.bytebay.api.dashboard;

import org.springframework.context.annotation.Profile;

import java.security.Principal;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;

@Profile("!identity")
@RestController
@RequestMapping(value = "/api/v1", produces = MediaType.APPLICATION_JSON_VALUE)
class CheckoutController {
    private final CommerceClient commerce;
    private final int deliveryFee;

    CheckoutController(CommerceClient commerce, @Value("${DELIVERY_FEE_KHR:8000}") int deliveryFee) {
        if (deliveryFee < 0) throw new IllegalArgumentException("Invalid delivery fee");
        this.commerce = commerce;
        this.deliveryFee = deliveryFee;
    }

    record Delivery(@NotNull UUID quoteId,
                    @NotBlank @Size(max=100) String recipient,
                    @NotBlank @Pattern(regexp="[+]?[0-9]{8,15}") String phone,
                    @NotBlank @Size(max=350) String address,
                    @NotBlank @Size(max=100) String city,
                    @NotNull @Pattern(regexp="cash_on_delivery|khqr") String method) {}
    record Checkout(String actorId, int fee, Delivery delivery) {}
    record Order(String actorId, UUID orderId, boolean cancel) {}

    @PostMapping("/checkout/quote")
    String review(Principal actor) {
        return commerce.exchange("/internal/checkout", new Checkout(actor.getName(), deliveryFee, null));
    }

    @PostMapping("/checkout")
    String place(Principal actor, @Valid @RequestBody Delivery delivery) {
        return commerce.exchange("/internal/checkout", new Checkout(actor.getName(), deliveryFee, delivery));
    }

    @GetMapping("/orders/{orderId}/delivery")
    String delivery(Principal actor, @PathVariable UUID orderId) {
        return commerce.exchange("/internal/delivery", new Order(actor.getName(), orderId, false));
    }

    @PostMapping("/orders/{orderId}/cancel")
    String cancel(Principal actor, @PathVariable UUID orderId) {
        return commerce.exchange("/internal/delivery", new Order(actor.getName(), orderId, true));
    }
}
