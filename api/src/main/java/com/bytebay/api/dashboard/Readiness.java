package com.bytebay.api.dashboard;

import com.bytebay.api.auth.IdentityClient;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

@Profile("gateway")
@RestController
class Readiness {
    private final CommerceClient commerce;
    private final IdentityClient identity;

    Readiness(CommerceClient commerce, IdentityClient identity) {
        this.commerce = commerce;
        this.identity = identity;
    }

    @GetMapping("/api/v1/ready")
    ResponseEntity<Void> ready() {
        try {
            identity.ready();
            commerce.ready();
            return ResponseEntity.noContent().build();
        } catch (RestClientException | ResponseStatusException unavailable) {
            return ResponseEntity.status(503).build();
        }
    }
}
