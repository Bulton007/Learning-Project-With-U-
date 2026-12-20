package com.bytebay.api.auth;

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

    private final AuthService auth;

    private final BrowserSessions browser;
    private final AuthStore store;

    AuthController(AuthService auth, BrowserSessions browser, AuthStore store) {
        this.browser = browser;
        this.store = store;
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

    record Profile(String sub, String displayName, String email, List<AuthStore.Seller> inventorySellers) {}

    @GetMapping("/me")
    Profile profile(BearerTokenAuthentication session) {
        var attributes = session.getTokenAttributes();
        return new Profile(session.getName(), (String) attributes.get("displayName"),
            (String) attributes.get("email"), store.inventorySellers(session.getName()));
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
