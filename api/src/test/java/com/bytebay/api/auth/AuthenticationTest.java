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
    "AUTH_DATA_KEY=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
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
        when(store.issue(eq(id), any(), eq(1800), eq(hash))).thenReturn(true);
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
        verify(store).issue(id, digest, 1800, hash);
        when(store.resolve(digest)).thenReturn(Optional.of(new AuthStore.Account(id, EMAIL, "Buyer", true, false, false, false)));
        var profile = send("auth/me", null, token);
        assertEquals(200, profile.statusCode());
        assertTrue(profile.body().contains(EMAIL));
        assertFalse(profile.body().contains(token));
        assertEquals(204, send("auth/logout", "", token).statusCode());
        verify(store).revoke(digest);
    }

    @Test
    void protectedRoutesCheckMailboxAndFactorBeforeCallingCommerce() throws Exception {
        String token = "b".repeat(43);
        UUID id = UUID.randomUUID();
        String path = "sellers/" + id + "/inventory";
        when(store.resolve(any())).thenReturn(Optional.of(new AuthStore.Account(id, EMAIL, "Buyer", false, false, false, false)));
        assertEquals(403, send("orders", null, token).statusCode());
        assertEquals(403, send(path, null, token).statusCode());
        when(store.resolve(any())).thenReturn(Optional.of(new AuthStore.Account(id, EMAIL, "Buyer", true, true, true, false)));
        assertEquals(403, send(path, null, token).statusCode());
        assertEquals(403, send("sellers/" + id + "/payments", null, token).statusCode());
        assertEquals(401, send("auth/mfa/setup", "{}", null).statusCode());
        assertEquals(400, send("auth/mfa/confirm", "{\"code\":\"12345\"}", token).statusCode());
        assertEquals(400, send("auth/reset", "{\"email\":\"test@example.test\",\"code\":\"00000000\",\"password\":\"short\"}", null).statusCode());
    }

    @Test
    void authenticatorInteroperabilityAndExpiredCode() {
        byte[] testSeed = "12345678901234567890".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
        assertEquals(1, SecurityFlow.match(testSeed, "287082", java.time.Instant.ofEpochSecond(59)));
        assertThrows(org.springframework.web.server.ResponseStatusException.class,
            () -> SecurityFlow.match(testSeed, "287082", java.time.Instant.ofEpochSecond(180)));
    }

    @Test
    void browserSessionRequiresClientHeaderAndUsesSecureCookie() throws Exception {
        UUID id = UUID.randomUUID();
        when(store.allow(any(), anyInt())).thenReturn(true);
        when(store.login(EMAIL)).thenReturn(Optional.of(new AuthStore.Login(id, encoder.encode(PASSWORD))));
        when(store.issue(eq(id), any(), anyInt(), anyString())).thenReturn(true);
        String body = """
            {"email":"buyer@example.test","password":"test phrase only for unit tests"}
            """;
        String base = "http://127.0.0.1:" + port + "/api/v1/auth/";
        assertEquals(400, send("auth/browser", body, null).statusCode());
        verifyNoInteractions(store);
        var request = HttpRequest.newBuilder(URI.create(base + "browser"))
            .header("X-ByteBay-Client", "web").header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(body)).build();
        var login = http.send(request, HttpResponse.BodyHandlers.ofString());
        assertEquals(204, login.statusCode());
        assertTrue(login.body().isEmpty());
        String cookie = login.headers().firstValue("set-cookie").orElseThrow();
        assertTrue(cookie.startsWith("__Host-bytebay-web="));
        for (String flag : new String[]{"HttpOnly", "Secure", "SameSite=Strict", "Max-Age=1800", "Path=/"}) {
            assertTrue(cookie.contains(flag), flag);
        }
        String pair = cookie.split(";")[0];
        byte[] digest = AuthService.digest(pair.split("=")[1]);
        when(store.resolve(digest)).thenReturn(Optional.of(new AuthStore.Account(id, EMAIL, "Buyer", true, false, false, false)));
        var me = HttpRequest.newBuilder(URI.create(base + "me")).header("Cookie", pair);
        assertEquals(401, http.send(me.build(), HttpResponse.BodyHandlers.discarding()).statusCode());
        me.setHeader("X-ByteBay-Client", "admin");
        assertEquals(401, http.send(me.build(), HttpResponse.BodyHandlers.discarding()).statusCode());
        me.setHeader("X-ByteBay-Client", "web");
        assertEquals(200, http.send(me.build(), HttpResponse.BodyHandlers.discarding()).statusCode());
        var logout = me.uri(URI.create(base + "logout")).POST(HttpRequest.BodyPublishers.noBody()).build();
        var response = http.send(logout, HttpResponse.BodyHandlers.discarding());
        assertEquals(204, response.statusCode());
        assertTrue(response.headers().firstValue("set-cookie").orElseThrow().contains("Max-Age=0"));
        verify(store).revoke(digest);
    }
}
