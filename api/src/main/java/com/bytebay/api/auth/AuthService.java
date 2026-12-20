package com.bytebay.api.auth;

import org.springframework.context.annotation.Profile;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.core.DefaultOAuth2AuthenticatedPrincipal;
import org.springframework.security.oauth2.core.OAuth2AuthenticatedPrincipal;
import org.springframework.security.oauth2.server.resource.introspection.BadOpaqueTokenException;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Profile("!gateway")
@Service
class AuthService implements Identity {
    static final int LIFETIME = 1800;
    private final AuthStore store;
    private final PasswordEncoder encoder;
    private final SecureRandom random = new SecureRandom();
    private final String dummy;

    AuthService(AuthStore store, PasswordEncoder encoder) {
        this.store = store;
        this.encoder = encoder;
        this.dummy = encoder.encode(randomToken());
    }

    @Override
    public List<AuthStore.Seller> inventorySellers(String id) {
        return store.inventorySellers(id);
    }

    private String randomToken() {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    static byte[] digest(String value) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private String checkLimit(String address, String email, String action) {
        String normalized = email.strip().toLowerCase(Locale.ROOT);
        if (normalized.length() > 320) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        if (!store.allow(digest("ip:" + address), 60)
                || !store.allow(digest(action + ":" + normalized), 10)) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        }
        return normalized;
    }

    @Override
    public void register(String address, String email, String name, String password) {
        String normalized = checkLimit(address, email, "register");
        store.register(normalized, name.strip(), encoder.encode(password));
    }

    @Override
    public String login(String address, String email, String password) {
        String normalized = checkLimit(address, email, "login");
        Optional<AuthStore.Login> account = store.login(normalized);
        // Unknown and disabled accounts also incur password verification work.
        boolean valid = encoder.matches(password, account.map(AuthStore.Login::encodedPassword).orElse(dummy));
        if (!valid || account.isEmpty()) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        String token = randomToken();
        if (!store.issue(account.get().id(), digest(token), LIFETIME)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        return token;
    }

    @Override
    public OAuth2AuthenticatedPrincipal introspect(String token) {
        if (!token.matches("[A-Za-z0-9_-]{43}")) throw new BadOpaqueTokenException("Invalid session");
        AuthStore.Account account = store.resolve(digest(token))
            .orElseThrow(() -> new BadOpaqueTokenException("Invalid session"));
        String id = account.id().toString();
        return new DefaultOAuth2AuthenticatedPrincipal(id, Map.of(
            "sub", id, "email", account.email(), "displayName", account.displayName()),
            java.util.List.of());
    }

    @Override
    public void logout(String token) {
        store.revoke(digest(token));
    }
}
