package com.bytebay.api.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Map;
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

    AuthController(AuthService auth) {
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

    @GetMapping("/me")
    Map<String, Object> profile(BearerTokenAuthentication session) {
        return session.getTokenAttributes();
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void logout(BearerTokenAuthentication session) {
        auth.logout(session.getToken().getTokenValue());
    }
}
