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
class ReturnController {
    private final CommerceClient commerce;

    ReturnController(CommerceClient commerce) {
        this.commerce = commerce;
    }

    record Request(@NotNull UUID lineId, @NotNull @Positive Integer quantity,
                   @NotNull @PositiveOrZero Integer revision, @NotBlank @Size(max=200) String reason) {}
    record Claim(String actorId, UUID orderId, Request data) {}
    record Queue(String actorId, UUID sellerId, String state, int offset, String search) {}
    record Action(@NotNull @Pattern(regexp="receive|decline|restock|quarantine|refund") String action,
                  @NotBlank @Size(max=200) String note, @Positive @Max(9007199254740991L) Long amountKhr) {}
    record Change(String actorId, UUID sellerId, UUID orderId, UUID returnId, Action data) {}

    @GetMapping("/orders/{orderId}/returns")
    String lines(Principal actor, @PathVariable UUID orderId) {
        return commerce.exchange("/internal/return-lines", new Claim(actor.getName(), orderId, null));
    }

    @PostMapping("/orders/{orderId}/returns")
    String request(Principal actor, @PathVariable UUID orderId, @Valid @RequestBody Request data) {
        return commerce.exchange("/internal/request-return", new Claim(actor.getName(), orderId, data));
    }

    @GetMapping("/sellers/{sellerId}/returns")
    String queue(Principal actor, @PathVariable UUID sellerId,
                 @RequestParam(defaultValue="open") @Pattern(regexp="all|open|requested|received|inspected|refunded|declined") String state,
                 @RequestParam(defaultValue="0") @PositiveOrZero int offset,
                 @RequestParam(defaultValue="") @Size(max=100) String search) {
        return commerce.exchange("/internal/return-queue", new Queue(actor.getName(), sellerId, state, offset, search.strip()));
    }

    @PostMapping("/sellers/{sellerId}/orders/{orderId}/returns/{returnId}")
    String process(Principal actor, @PathVariable UUID sellerId, @PathVariable UUID orderId,
                   @PathVariable UUID returnId, @Valid @RequestBody Action data) {
        return commerce.exchange("/internal/process-return",
            new Change(actor.getName(), sellerId, orderId, returnId, data));
    }
}
