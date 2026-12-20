package com.bytebay.api.dashboard;

import java.net.http.HttpClient;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;

@Component
final class CommerceClient {
    private final RestClient client;

    CommerceClient(@Value("${bytebay.commerce.port}") int port,
                   @Value("${bytebay.commerce.secret}") String secret) {
        if (!secret.matches("[A-Za-z0-9_-]{43,128}")) {
            throw new IllegalArgumentException("Provide a random COMMERCE_SECRET of at least 32 bytes in base64url or hex");
        }
        var http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2))
            .followRedirects(HttpClient.Redirect.NEVER).build();
        var requests = new JdkClientHttpRequestFactory(http);
        requests.setReadTimeout(Duration.ofSeconds(6));
        client = RestClient.builder()
            .requestFactory(requests)
            .baseUrl("http://127.0.0.1:" + port)
            .defaultHeaders(headers -> headers.setBearerAuth(secret))
            .build();
    }

    String exchange(String endpoint, Object payload) {
        try {
            return client.post().uri(endpoint).contentType(MediaType.APPLICATION_JSON)
                .body(payload).retrieve().body(String.class);
        } catch (RestClientResponseException ex) {
            throw new ResponseStatusException(switch (ex.getStatusCode().value()) {
                case 400 -> HttpStatus.BAD_REQUEST;
                case 403 -> HttpStatus.FORBIDDEN;
                case 409 -> HttpStatus.CONFLICT;
                case 413 -> HttpStatus.PAYLOAD_TOO_LARGE;
                default -> HttpStatus.SERVICE_UNAVAILABLE;
            });
        } catch (RestClientException ex) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        }
    }
}
