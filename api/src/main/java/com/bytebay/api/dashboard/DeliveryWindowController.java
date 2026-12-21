package com.bytebay.api.dashboard;

import java.security.Principal;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.context.annotation.Profile;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;

@Profile("!identity")
@RestController
@RequestMapping(value = "/api/v1", produces = MediaType.APPLICATION_JSON_VALUE)
class DeliveryWindowController {
    private final CommerceClient commerce;

    DeliveryWindowController(CommerceClient commerce) {
        this.commerce = commerce;
    }

    record Window(@NotNull @Pattern(regexp="[0-9]{4}-[0-9]{2}-[0-9]{2}") String day,
                  @NotNull @Pattern(regexp="morning|afternoon|evening") String slot,
                  @NotNull @Min(0) Integer version) {}
    record Change(String actorId, UUID sellerId, UUID orderId, boolean confirmed, Window window) {}

    @PostMapping("/orders/{orderId}/shipments/{sellerId}/window")
    String request(Principal actor, @PathVariable UUID sellerId, @PathVariable UUID orderId,
                   @Valid @RequestBody Window window) {
        return commerce.exchange("/internal/delivery-window",
            new Change(actor.getName(), sellerId, orderId, false, window));
    }

    @PostMapping("/sellers/{sellerId}/orders/{orderId}/window")
    String confirm(Principal actor, @PathVariable UUID sellerId, @PathVariable UUID orderId,
                   @Valid @RequestBody Window window) {
        return commerce.exchange("/internal/delivery-window",
            new Change(actor.getName(), sellerId, orderId, true, window));
    }
}
