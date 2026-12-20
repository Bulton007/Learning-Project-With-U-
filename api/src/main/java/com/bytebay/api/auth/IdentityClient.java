package com.bytebay.api.auth;

import com.bytebay.api.ServiceHttp;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.core.DefaultOAuth2AuthenticatedPrincipal;
import org.springframework.security.oauth2.core.OAuth2AuthenticatedPrincipal;
import org.springframework.security.oauth2.server.resource.introspection.BadOpaqueTokenException;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;

@Profile("gateway")
@Service
public class IdentityClient implements Identity {
    private final RestClient identity;

    IdentityClient(@Value("${IDENTITY_URL:http://127.0.0.1:8094}") String origin,
                   @Value("${IDENTITY_SECRET}") String key) {
        identity = ServiceHttp.client(origin, key);
    }

    private <T> T post(String operation, Object input, Class<T> type) {
        try {
            var result = identity.post().uri("/internal/identity/" + operation)
                .contentType(MediaType.APPLICATION_JSON).body(input).retrieve().body(type);
            if (result == null && type != Void.class) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
            return result;
        } catch (RestClientResponseException ex) {
            throw new ResponseStatusException(switch (ex.getStatusCode().value()) {
                case 400 -> HttpStatus.BAD_REQUEST;
                case 401 -> HttpStatus.UNAUTHORIZED;
                case 429 -> HttpStatus.TOO_MANY_REQUESTS;
                default -> HttpStatus.SERVICE_UNAVAILABLE;
            });
        } catch (RestClientException ex) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        }
    }

    public void ready() {
        post("ready", Map.of(), Void.class);
    }

    @Override
    public void register(String address, String email, String name, String password) {
        post("register", new IdentityEndpoint.SignUp(address,
            new AuthController.Registration(email, name, password)), Void.class);
    }

    @Override
    public String login(String address, String email, String password) {
        return post("login", new IdentityEndpoint.SignIn(address,
            new AuthController.Credentials(email, password)), IdentityEndpoint.Token.class).value();
    }

    @Override
    public OAuth2AuthenticatedPrincipal introspect(String token) {
        try {
            var account = post("resolve", new IdentityEndpoint.Token(token), IdentityEndpoint.Account.class);
            return new DefaultOAuth2AuthenticatedPrincipal(account.sub(), Map.of(
                "sub", account.sub(), "email", account.email(), "displayName", account.displayName()), List.of());
        } catch (ResponseStatusException ex) {
            if (ex.getStatusCode().value() == 401) throw new BadOpaqueTokenException("Invalid session");
            throw ex;
        }
    }

    @Override
    public List<AuthStore.Seller> inventorySellers(String id) {
        return List.of(post("sellers", UUID.fromString(id), AuthStore.Seller[].class));
    }

    @Override
    public void logout(String token) {
        post("logout", new IdentityEndpoint.Token(token), Void.class);
    }
}
