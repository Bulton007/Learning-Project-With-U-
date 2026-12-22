package com.bytebay.api.auth;

import org.springframework.context.annotation.Profile;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.server.resource.authentication.BearerTokenAuthentication;
import org.springframework.web.bind.annotation.*;

@Profile("!identity")
@RestController
@RequestMapping("/api/v1/auth")
class AuthController {
    record Registration(@NotBlank @Email @Size(max=320) String email,
                        @NotBlank @Size(max=128) String displayName,
                        @NotBlank @Size(min=15,max=128) String password) {
        @Override public String toString() { return "Registration[redacted]"; }
    }
    record Credentials(@NotBlank @Email @Size(max=320) String email,
                       @NotBlank @Size(max=128) String password) {
        @Override public String toString() { return "Credentials[redacted]"; }
    }
    record Session(String accessToken, String tokenType, int expiresIn) {
        @Override public String toString() { return "Session[redacted]"; }
    }

    private final Identity auth;

    private final BrowserSessions browser;

    AuthController(Identity auth, BrowserSessions browser) {
        this.browser = browser;
        this.auth = auth;
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void register(@Valid @RequestBody Registration input, HttpServletRequest request) {
        auth.register(request.getRemoteAddr(), input.email(), input.displayName(), input.password());
    }

    @PostMapping("/login")
    Session login(@Valid @RequestBody Credentials input, HttpServletRequest request) {
        String token = auth.login(request.getRemoteAddr(), input.email(), input.password());
        return new Session(token, "Bearer", AuthService.LIFETIME);
    }

    @PostMapping("/browser")
    ResponseEntity<Void> browserLogin(@Valid @RequestBody Credentials input, HttpServletRequest request) {
        String name = browser.requireClient(request);
        String token = auth.login(request.getRemoteAddr(), input.email(), input.password());
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, browser.cookie(name, token).toString()).build();
    }

    record Profile(String sub, String displayName, String email, List<AuthStore.Seller> inventorySellers,
                   boolean emailVerified, boolean mailboxFresh, boolean staff, boolean mfaEnrolled, boolean mfaVerified) {}

    @GetMapping("/me")
    Profile profile(BearerTokenAuthentication session) {
        var attributes = session.getTokenAttributes();
        boolean verified = Boolean.TRUE.equals(attributes.get("verified"));
        boolean elevated = Boolean.TRUE.equals(attributes.get("elevated"));
        List<AuthStore.Seller> sellers = verified ? auth.inventorySellers(session.getName()) : List.of();
        return new Profile(session.getName(), (String) attributes.get("displayName"),
            (String) attributes.get("email"), elevated ? sellers : List.of(), verified,
            Boolean.TRUE.equals(attributes.get("fresh")), !sellers.isEmpty(), Boolean.TRUE.equals(attributes.get("enrolled")), elevated);
    }

    @PostMapping("/logout")
    ResponseEntity<Void> logout(BearerTokenAuthentication session, HttpServletRequest request) {
        auth.logout(session.getToken().getTokenValue());
        var response = ResponseEntity.noContent();
        if (request.getHeader(HttpHeaders.AUTHORIZATION) == null) {
            response.header(HttpHeaders.SET_COOKIE, browser.cookie(browser.requireClient(request), "").toString());
        }
        return response.build();
    }
}
