package com.bytebay.api.dashboard;

import java.security.Principal;
import java.util.List;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.context.annotation.Profile;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;

@Profile("!identity")
@RestController
@RequestMapping(value = "/api/v1", produces = MediaType.APPLICATION_JSON_VALUE)
class NotificationController {
    private final CommerceClient commerce;

    NotificationController(CommerceClient commerce) {
        this.commerce = commerce;
    }

    record Receipt(@NotEmpty @Size(max=15) List<@NotNull @Pattern(regexp="[a-z]+-[a-zA-Z0-9-]{1,50}") String> ids) {}
    record Feed(String actorId, UUID sellerId, int offset, boolean unread, List<String> ids) {}

    private String exchange(Feed feed) {
        return commerce.exchange(feed.sellerId() == null ? "/internal/customer-notices" : "/internal/stock-notices", feed);
    }

    @GetMapping({"/notifications", "/sellers/{sellerId}/notifications"})
    String list(Principal actor, @PathVariable(required=false) UUID sellerId,
                @RequestParam(defaultValue="0") @Min(0) int offset,
                @RequestParam(defaultValue="false") boolean unread) {
        return exchange(new Feed(actor.getName(), sellerId, offset, unread, null));
    }

    @PostMapping({"/notifications/read", "/sellers/{sellerId}/notifications/read"})
    String read(Principal actor, @PathVariable(required=false) UUID sellerId, @Valid @RequestBody Receipt body) {
        return exchange(new Feed(actor.getName(), sellerId, 0, false, body.ids()));
    }
}
