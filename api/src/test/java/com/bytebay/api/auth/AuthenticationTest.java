package com.bytebay.api.auth;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import java.net.URI;
import java.net.http.*;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.beans.factory.annotation.Autowired;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "AUTH_SQL_USER=test", "AUTH_SQL_PASSWORD=test",
    "COMMERCE_SECRET=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
})
class AuthenticationTest {
    @LocalServerPort int port;
    @MockitoBean AuthStore store;
    @Autowired PasswordEncoder encoder;
    private final HttpClient http = HttpClient.newHttpClient();
    private static final String EMAIL = "buyer@example.test";
    private static final String PASSWORD = "test phrase only for unit tests";

    HttpResponse<String> send(String endpoint, String json, String token) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/v1/" + endpoint));
        if (token != null) request.header("Authorization", "Bearer " + token);
        if (json != null) request.header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(json));
        return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void unauthenticatedRequestsAndExpiredTokensAreRejected() throws Exception {
        assertEquals(401, send("orders", null, null).statusCode());
        assertEquals(401, send("auth/me", null, "malformed").statusCode());
        assertEquals(401, send("auth/me", null, "a".repeat(43)).statusCode());
        assertEquals(401, send("auth/me?access_token=" + "a".repeat(43), null, null).statusCode());
    }

    @Test
    void registrationValidatesFieldsAndRejectsRoleAssignment() throws Exception {
        String shortPassword = """
            {"email":"buyer@example.test","displayName":"Buyer","password":"short"}
            """;
        var invalid = send("auth/register", shortPassword, null);
        assertEquals(400, invalid.statusCode());
        assertTrue(invalid.body().isEmpty());
        String sqlRole = """
            {"email":"buyer@example.test","displayName":"Buyer","password":"test phrase only for unit tests","role":"manager"}
            """;
        assertEquals(400, send("auth/register", sqlRole, null).statusCode());
        verifyNoInteractions(store);
    }

    @Test
    void repeatedAttemptsAreLimitedBeforePasswordVerification() throws Exception {
        var denied = send("auth/login", """
            {"email":"buyer@example.test","password":"arbitrary"}
            """, null);
        assertEquals(429, denied.statusCode());
        assertEquals("60", denied.headers().firstValue("Retry-After").orElseThrow());
        verify(store, never()).login(anyString());
    }

    @Test
    void loginAndRevocationUseOnlySessionDigestsAtRest() throws Exception {
        UUID id = UUID.randomUUID();
        String hash = encoder.encode(PASSWORD);
        assertTrue(hash.startsWith("$argon2id$"));
        when(store.allow(any(), anyInt())).thenReturn(true);
        when(store.login(EMAIL)).thenReturn(Optional.of(new AuthStore.Login(id, hash)));
        when(store.issue(eq(id), any(), eq(1800))).thenReturn(true);
        String body = """
            {"email":"BUYER@example.test","password":"test phrase only for unit tests"}
            """;
        assertEquals(401, send("auth/login", body.replace(PASSWORD, "incorrect"), null).statusCode());
        var login = send("auth/login", body, null);
        assertEquals(200, login.statusCode());
        assertTrue(login.headers().firstValue("cache-control").orElse("").contains("no-store"));
        assertTrue(login.headers().firstValue("set-cookie").isEmpty());
        String token = login.body().split("\"accessToken\":\"")[1].split("\"")[0];
        assertEquals(43, token.length());
        byte[] digest = AuthService.digest(token);
        verify(store).issue(id, digest, 1800);
        when(store.resolve(digest)).thenReturn(Optional.of(new AuthStore.Account(id, EMAIL, "Buyer")));
        var profile = send("auth/me", null, token);
        assertEquals(200, profile.statusCode());
        assertTrue(profile.body().contains(EMAIL));
        assertFalse(profile.body().contains(token));
        assertEquals(204, send("auth/logout", "", token).statusCode());
        verify(store).revoke(digest);
    }
}
