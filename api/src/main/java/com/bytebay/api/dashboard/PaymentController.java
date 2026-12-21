package com.bytebay.api.dashboard;

import jakarta.validation.constraints.*;
import java.security.Principal;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;

@Profile("!identity")
@RestController
@RequestMapping(value = "/api/v1", produces = MediaType.APPLICATION_JSON_VALUE)
class PaymentController {
    private final CommerceClient commerce;

    PaymentController(CommerceClient commerce) {
        this.commerce = commerce;
    }

    record History(String actorId, UUID sellerId, int offset, String state, String search, int limit) {}
    record Check(String actorId, UUID sellerId, UUID orderId) {}

    @GetMapping({"/payments", "/sellers/{sellerId}/payments"})
    String history(Principal actor, @PathVariable(required=false) UUID sellerId,
                   @RequestParam(defaultValue="0") @Min(0) int offset,
                   @RequestParam(defaultValue="all") @Pattern(regexp="all|pending|paid|voided|failed|refunded|review") String state,
                   @RequestParam(defaultValue="") @Size(max=100) String search,
                   @RequestParam(defaultValue="20") @Min(1) @Max(100) int limit) {
        return commerce.exchange("/internal/payments",
            new History(actor.getName(), sellerId, offset, state, search.strip(), limit));
    }

    // No client-provided payment result, amount, account or provider identifier.
    @PostMapping({"/payments/{orderId}/verify", "/sellers/{sellerId}/payments/{orderId}/verify"})
    String verify(Principal actor, @PathVariable(required=false) UUID sellerId, @PathVariable UUID orderId) {
        return commerce.exchange("/internal/payment-check", new Check(actor.getName(), sellerId, orderId));
    }
}
