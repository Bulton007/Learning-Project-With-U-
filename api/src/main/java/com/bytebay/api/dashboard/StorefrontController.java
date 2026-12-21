package com.bytebay.api.dashboard;

import org.springframework.context.annotation.Profile;

import java.security.Principal;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;

@Profile("!identity")
@RestController
@RequestMapping(value="/api/v1", produces=MediaType.APPLICATION_JSON_VALUE)
class StorefrontController {
    private final CommerceClient commerce;

    StorefrontController(CommerceClient commerce) {
        this.commerce = commerce;
    }

    record Catalog(UUID skuId, String search, String category, String brand, UUID sellerId, boolean inStock,
                   Long minimum, Long maximum, String sort, int offset, int limit) {}
    record ListRequest(String actorId, String list, UUID skuId, Integer quantity, Integer previous) {}
    record Quantity(@NotNull @Positive Integer quantity, @NotNull @Min(0) Integer previous) {}

    @GetMapping("/catalog")
    String browse(@RequestParam(defaultValue="") @Size(max=100) String search,
                  @RequestParam(required=false) @Pattern(regexp="desktop|laptop|accessory|component|furniture") String category,
                  @RequestParam(required=false) @Size(max=128) String brand,
                  @RequestParam(required=false) UUID sellerId,
                  @RequestParam(defaultValue="false") boolean inStock,
                  @RequestParam(required=false) @Min(0) @Max(9007199254740991L) Long minimum,
                  @RequestParam(required=false) @Min(0) @Max(9007199254740991L) Long maximum,
                  @RequestParam(defaultValue="newest") @Pattern(regexp="newest|price_asc|price_desc|name") String sort,
                  @RequestParam(defaultValue="0") @Min(0) int offset,
                  @RequestParam(defaultValue="12") @Min(1) @Max(48) int limit) {
        return commerce.exchange("/internal/catalog", new Catalog(null, search.strip(), category, brand, sellerId,
            inStock, minimum, maximum, sort, offset, limit));
    }

    @GetMapping("/catalog/options")
    String options() {
        return commerce.exchange("/internal/catalog-options", Map.of());
    }

    @GetMapping("/catalog/{skuId}")
    String details(@PathVariable UUID skuId) {
        return commerce.exchange("/internal/catalog",
            new Catalog(skuId, "", null, null, null, false, null, null, "newest", 0, 1));
    }

    @GetMapping("/{list:cart|wishlist}")
    String list(Principal actor, @PathVariable String list) {
        return commerce.exchange("/internal/shopping-list", new ListRequest(actor.getName(), list, null, null, null));
    }

    @PutMapping("/wishlist/{skuId}")
    String save(Principal actor, @PathVariable UUID skuId) {
        return change(actor, "wishlist", skuId, 1, null);
    }

    @PutMapping("/cart/{skuId}")
    String update(Principal actor, @PathVariable UUID skuId, @Valid @RequestBody Quantity input) {
        return change(actor, "cart", skuId, input.quantity(), input.previous());
    }

    @DeleteMapping("/cart/{skuId}")
    String remove(Principal actor, @PathVariable UUID skuId, @RequestParam @Positive int previous) {
        return change(actor, "cart", skuId, 0, previous);
    }

    @DeleteMapping("/wishlist/{skuId}")
    String unsave(Principal actor, @PathVariable UUID skuId) {
        return change(actor, "wishlist", skuId, 0, null);
    }

    private String change(Principal actor, String list, UUID sku, int quantity, Integer previous) {
        return commerce.exchange("/internal/shopping-item", new ListRequest(actor.getName(), list, sku, quantity, previous));
    }
}
