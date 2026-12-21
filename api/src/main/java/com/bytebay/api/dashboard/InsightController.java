package com.bytebay.api.dashboard;

import java.security.Principal;
import java.util.UUID;
import jakarta.validation.constraints.Pattern;
import org.springframework.context.annotation.Profile;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;

@Profile("!identity")
@RestController
@RequestMapping(value = "/api/v1", produces = MediaType.APPLICATION_JSON_VALUE)
class InsightController {
    private final CommerceClient commerce;

    InsightController(CommerceClient commerce) {
        this.commerce = commerce;
    }

    record Range(String actorId, UUID sellerId, int days, UUID warehouse) {}

    @GetMapping({"/insights", "/sellers/{sellerId}/insights"})
    String insights(Principal actor, @PathVariable(required=false) UUID sellerId,
                    @RequestParam(defaultValue="7") @Pattern(regexp="7|30") String days,
                    @RequestParam(required=false) UUID warehouse) {
        var path = sellerId == null ? "/internal/customer-insights" : "/internal/stock-insights";
        return commerce.exchange(path, new Range(actor.getName(), sellerId, Integer.parseInt(days),
            sellerId == null ? null : warehouse));
    }
}
