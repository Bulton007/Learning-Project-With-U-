package com.bytebay.api.dashboard;

import java.security.Principal;
import java.time.LocalDate;
import java.util.UUID;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping(value = "/api/v1", produces = MediaType.APPLICATION_JSON_VALUE)
class DashboardController {
    private final CommerceClient commerce;

    DashboardController(CommerceClient commerce) {
        this.commerce = commerce;
    }

    record Orders(String actorId, int offset) {}
    record Inventory(String actorId, UUID sellerId, UUID warehouse, String status,
                     String search, int offset, int limit) {}
    record Incoming(String actorId, UUID sellerId, LocalDate through) {}

    @GetMapping("/orders")
    String orders(Principal actor, @RequestParam(defaultValue = "0") @Min(0) int offset) {
        return commerce.read("/internal/orders", new Orders(actor.getName(), offset));
    }

    @GetMapping("/sellers/{sellerId}/inventory")
    String inventory(Principal actor, @PathVariable UUID sellerId,
                     @RequestParam(required = false) UUID warehouse,
                     @RequestParam(defaultValue = "All") @Size(max = 20) String status,
                     @RequestParam(defaultValue = "") @Size(max = 100) String search,
                     @RequestParam(defaultValue = "0") @Min(0) int offset,
                     @RequestParam(defaultValue = "50") @Min(1) @Max(100) int limit) {
        return commerce.read("/internal/inventory",
            new Inventory(actor.getName(), sellerId, warehouse, status, search, offset, limit));
    }

    @GetMapping("/sellers/{sellerId}/incoming")
    String incoming(Principal actor, @PathVariable UUID sellerId,
                    @RequestParam(required = false) LocalDate through) {
        return commerce.read("/internal/incoming", new Incoming(actor.getName(), sellerId, through));
    }
}
