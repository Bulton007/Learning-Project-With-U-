package com.bytebay.api.dashboard;

import org.springframework.context.annotation.Profile;

import java.security.Principal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@Profile("!identity")
@RestController
@RequestMapping(value = "/api/v1/sellers/{sellerId}", produces = MediaType.APPLICATION_JSON_VALUE)
class AdministrationController {
    private final CommerceClient commerce;

    AdministrationController(CommerceClient commerce) {
        this.commerce = commerce;
    }

    record Query(String actorId, UUID sellerId, String resource, UUID targetId, int offset, int limit, String search, boolean activeOnly) {}
    record Command(String actorId, UUID sellerId, UUID requestId, String operation, UUID targetId, Object data) {}
    record Warehouse(@NotBlank @Size(max=128) String name,
                     @NotNull @Pattern(regexp="[A-Z0-9][A-Z0-9._-]{0,31}") String code) {}
    record Supplier(@NotBlank @Size(max=128) String name, @Size(max=200) String contact,
                    @NotNull Boolean active, UUID version) {}
    record Product(@NotBlank @Size(max=128) String name, @Size(max=128) String brand,
                   @NotNull @Pattern(regexp="desktop|laptop|component|accessory|furniture") String category,
                   @NotNull @Min(0) @Max(999999999999L) Long priceKhr,
                   @NotNull @Min(0) @Max(600) Integer warrantyMonths,
                   @Size(max=1024) @Pattern(regexp="https://[a-zA-Z0-9.-]+(?::[0-9]{1,5})?(?:/[^\\s]*)?") String imageUrl,
                   @NotNull @Size(max=24) Map<@NotBlank @Size(max=64) String, @NotBlank @Size(max=256) String> specs,
                   @NotNull Boolean active, UUID version,
                   @Pattern(regexp="[A-Z0-9][A-Z0-9._-]{1,63}") String code, UUID warehouseId,
                   @Min(0) Integer reorderPoint) {}
    record Threshold(@NotNull @Min(0) Integer previous, @NotNull @Min(0) Integer reorderPoint) {}
    record Position(@NotNull UUID warehouseId, @NotNull @Min(0) Integer reorderPoint) {}
    record Line(@NotNull UUID positionId, @NotNull @Positive Integer units,
                @NotNull @Min(0) @Max(999999999999L) Long unitCostKhr) {}
    record Purchase(@NotNull UUID warehouseId, @NotNull UUID supplierId, @NotBlank @Size(max=128) String reference,
                    @NotNull LocalDate expectedOn, @NotEmpty @Size(max=25) List<@NotNull @Valid Line> lines) {}
    record Movement(@NotNull UUID positionId, UUID purchaseLineId,
                    @NotNull @Pattern(regexp="adjust_in|adjust_out|hold|clear_hold|receive|cancel_incoming") String kind,
                    @NotNull @Positive Integer units, @NotBlank @Size(max=300) String reason) {}

    private String query(Principal actor, UUID seller, String resource, UUID target, int offset, int limit) {
        return commerce.exchange("/internal/administration", new Query(actor.getName(), seller, resource, target, offset, limit, "", false));
    }

    private String change(Principal actor, UUID seller, UUID key, String operation, UUID target, Object data) {
        return commerce.exchange("/internal/command", new Command(actor.getName(), seller, key, operation, target, data));
    }

    @GetMapping("/products/{skuId}")
    String product(Principal actor, @PathVariable UUID sellerId, @PathVariable UUID skuId) {
        return query(actor, sellerId, "product", skuId, 0, 1);
    }

    @GetMapping("/suppliers")
    String suppliers(Principal actor, @PathVariable UUID sellerId,
                     @RequestParam(defaultValue="0") @Min(0) int offset,
                     @RequestParam(defaultValue="25") @Min(1) @Max(100) int limit,
                     @RequestParam(defaultValue="") @Size(max=100) String search,
                     @RequestParam(defaultValue="false") boolean activeOnly) {
        return commerce.exchange("/internal/administration",
            new Query(actor.getName(), sellerId, "suppliers", null, offset, limit, search.strip(), activeOnly));
    }

    @GetMapping("/purchase-orders")
    String purchases(Principal actor, @PathVariable UUID sellerId,
                     @RequestParam(defaultValue="0") @Min(0) int offset,
                     @RequestParam(defaultValue="25") @Min(1) @Max(100) int limit) {
        return query(actor, sellerId, "purchases", null, offset, limit);
    }

    @GetMapping("/history")
    String history(Principal actor, @PathVariable UUID sellerId, @RequestParam(required=false) UUID positionId,
                   @RequestParam(defaultValue="0") @Min(0) int offset,
                     @RequestParam(defaultValue="25") @Min(1) @Max(100) int limit) {
        return query(actor, sellerId, "history", positionId, offset, limit);
    }

    @PostMapping("/warehouses")
    String warehouse(Principal actor, @PathVariable UUID sellerId, @RequestHeader("Idempotency-Key") UUID key,
                     @Valid @RequestBody Warehouse body) {
        return change(actor, sellerId, key, "warehouse", null, body);
    }

    @PostMapping("/products")
    String createProduct(Principal actor, @PathVariable UUID sellerId, @RequestHeader("Idempotency-Key") UUID key,
                         @Valid @RequestBody Product body) {
        if (body.code() == null || body.warehouseId() == null || body.reorderPoint() == null || body.version() != null)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        return change(actor, sellerId, key, "product_create", null, body);
    }

    @PutMapping("/products/{skuId}")
    String editProduct(Principal actor, @PathVariable UUID sellerId, @PathVariable UUID skuId,
                       @RequestHeader("Idempotency-Key") UUID key, @Valid @RequestBody Product body) {
        if (body.version() == null || body.code() != null || body.warehouseId() != null || body.reorderPoint() != null)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        return change(actor, sellerId, key, "product_update", skuId, body);
    }

    @PostMapping("/products/{skuId}/positions")
    String addPosition(Principal actor, @PathVariable UUID sellerId, @PathVariable UUID skuId,
                       @RequestHeader("Idempotency-Key") UUID key, @Valid @RequestBody Position body) {
        return change(actor, sellerId, key, "position", skuId, body);
    }

    @PostMapping("/suppliers")
    String createSupplier(Principal actor, @PathVariable UUID sellerId,
                          @RequestHeader("Idempotency-Key") UUID key, @Valid @RequestBody Supplier body) {
        if (body.version() != null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        return change(actor, sellerId, key, "supplier_create", null, body);
    }

    @PutMapping("/suppliers/{supplierId}")
    String editSupplier(Principal actor, @PathVariable UUID sellerId, @PathVariable UUID supplierId,
                        @RequestHeader("Idempotency-Key") UUID key, @Valid @RequestBody Supplier body) {
        if (body.version() == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        return change(actor, sellerId, key, "supplier_update", supplierId, body);
    }

    @PostMapping("/purchase-orders")
    String purchase(Principal actor, @PathVariable UUID sellerId,
                    @RequestHeader("Idempotency-Key") UUID key, @Valid @RequestBody Purchase body) {
        return change(actor, sellerId, key, "purchase", null, body);
    }

    @PutMapping("/positions/{positionId}/reorder-point")
    String setReorderPoint(Principal actor, @PathVariable UUID sellerId, @PathVariable UUID positionId,
                           @RequestHeader("Idempotency-Key") UUID key, @Valid @RequestBody Threshold body) {
        return change(actor, sellerId, key, "reorder", positionId, body);
    }

    @PostMapping("/stock-movements")
    String move(Principal actor, @PathVariable UUID sellerId,
                @RequestHeader("Idempotency-Key") UUID key, @Valid @RequestBody Movement body) {
        return change(actor, sellerId, key, "movement", null, body);
    }
}
