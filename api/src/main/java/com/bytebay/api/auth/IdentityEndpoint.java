package com.bytebay.api.auth;

import com.bytebay.api.ServiceHttp;
import jakarta.servlet.DispatcherType;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.server.resource.introspection.BadOpaqueTokenException;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@Profile("identity")
@RestController
@RequestMapping("/internal/identity")
class IdentityEndpoint {
    record SignIn(String address, AuthController.Credentials credentials) {}
    record SignUp(String address, AuthController.Registration registration) {}
    record Token(String value) {
        @Override public String toString() { return "Token[redacted]"; }
    }
    @PostMapping("/security")
    SecurityFlow.Result security(@RequestBody SecurityFlow.Command request) {
        return service.security(request);
    }

    private final AuthService service;

    private final AuthStore store;

    IdentityEndpoint(AuthService service, AuthStore store) {
        this.store = store;
        this.service = service;
    }

    @Bean
    SecurityFilterChain privateApi(HttpSecurity http, @Value("${IDENTITY_SECRET}") String key) throws Exception {
        byte[] expected = ("Bearer " + ServiceHttp.secret(key)).getBytes(StandardCharsets.UTF_8);
        return http.csrf(csrf -> csrf.disable()).requestCache(cache -> cache.disable())
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .logout(out -> out.disable())
            .authorizeHttpRequests(r -> r
                .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                .requestMatchers(HttpMethod.POST, "/internal/identity/*")
                .access((auth, ctx) -> {
                    String header = ctx.getRequest().getHeader("Authorization");
                    return new AuthorizationDecision(header != null &&
                        MessageDigest.isEqual(expected, header.getBytes(StandardCharsets.UTF_8)));
                }).anyRequest().denyAll()).build();
    }

    @PostMapping("/ready")
    void ready() {
        store.ready();
    }

    @PostMapping("/register")
    void register(@RequestBody SignUp request) {
        var input = request.registration();
        service.register(request.address(), input.email(), input.displayName(), input.password());
    }

    @PostMapping("/login")
    Token login(@RequestBody SignIn request) {
        var input = request.credentials();
        return new Token(service.login(request.address(), input.email(), input.password()));
    }

    @PostMapping("/resolve")
    AuthStore.Account resolve(@RequestBody Token token) {
        try {
            var account = service.introspect(token.value());
            return new AuthStore.Account(UUID.fromString(account.getName()), account.getAttribute("email"),
                account.getAttribute("displayName"), account.getAttribute("verified"), account.getAttribute("fresh"),
                account.getAttribute("enrolled"), account.getAttribute("elevated"));
        } catch (BadOpaqueTokenException rejected) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
    }

    @PostMapping("/sellers")
    List<AuthStore.Seller> sellers(@RequestBody UUID accountId) {
        return service.inventorySellers(accountId.toString());
    }

    @PostMapping("/logout")
    void logout(@RequestBody Token token) {
        service.logout(token.value());
    }
}
