package com.bytebay.api.dashboard;

import org.springframework.context.annotation.Profile;

import java.security.Principal;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;

@Profile("!identity")
@RestController
@RequestMapping(value = "/api/v1/sellers/{sellerId}", produces = MediaType.APPLICATION_JSON_VALUE)
class SellerOrderController {
    private final CommerceClient commerce;

    SellerOrderController(CommerceClient commerce) {
        this.commerce = commerce;
    }

    record Read(String actorId, UUID sellerId, UUID orderId, boolean summary, String stage, String search, int offset, int limit, String schedule) {}
    record Action(@NotNull @Pattern(regexp="accept|pack|dispatch|deliver|collect|return|refund") String action,
                  @NotNull @Size(max=200) String note, @Min(0) @Max(9007199254740991L) Long amountKhr) {}
    record Change(String actorId, UUID sellerId, UUID orderId, UUID requestId, Action data) {}

    @GetMapping("/orders")
    String orders(Principal actor, @PathVariable UUID sellerId,
                  @RequestParam(defaultValue="All") @Pattern(regexp="All|New|Accepted|Packed|Shipped|Delivered|Collected|Returned|Refunded|Cancelled|Awaiting payment|Delivered [(]QR[)]") String stage,
                  @RequestParam(defaultValue="") @Size(max=100) String search,
                  @RequestParam(defaultValue="0") @Min(0) int offset,
                  @RequestParam(defaultValue="all") @Pattern(regexp="all|requests|unplanned|today|upcoming|overdue") String schedule,
                  @RequestParam(defaultValue="20") @Min(1) @Max(100) int limit) {
        return commerce.exchange("/internal/seller-orders",
            new Read(actor.getName(), sellerId, null, false, stage, search.strip(), offset, limit, schedule));
    }

    @GetMapping("/order-summary")
    String summary(Principal actor, @PathVariable UUID sellerId) {
        return commerce.exchange("/internal/seller-orders",
            new Read(actor.getName(), sellerId, null, true, "All", "", 0, 20, "all"));
    }

    @GetMapping("/orders/{orderId}")
    String details(Principal actor, @PathVariable UUID sellerId, @PathVariable UUID orderId) {
        return commerce.exchange("/internal/seller-orders",
            new Read(actor.getName(), sellerId, orderId, false, "All", "", 0, 20, "all"));
    }

    @PostMapping("/orders/{orderId}/actions")
    String apply(Principal actor, @PathVariable UUID sellerId, @PathVariable UUID orderId,
                 @RequestHeader("Idempotency-Key") UUID requestId, @Valid @RequestBody Action data) {
        return commerce.exchange("/internal/seller-order-action",
            new Change(actor.getName(), sellerId, orderId, requestId, data));
    }
}
