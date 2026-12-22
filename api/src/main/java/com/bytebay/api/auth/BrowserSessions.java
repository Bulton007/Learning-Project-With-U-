package com.bytebay.api.auth;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseCookie;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.server.resource.web.BearerTokenResolver;
import org.springframework.security.oauth2.server.resource.web.DefaultBearerTokenResolver;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.WebUtils;

@Component
final class BrowserSessions implements BearerTokenResolver {
    private final DefaultBearerTokenResolver bearer = new DefaultBearerTokenResolver();
    private final boolean secure;

    BrowserSessions(@Value("${BROWSER_COOKIE_SECURE:true}") boolean secure) {
        this.secure = secure;
    }

    // Only same-origin JS can set this non-simple header. Do not enable CORS.
    // The selector isolates the two sessions on localhost. It never grants a role.
    private String cookieName(HttpServletRequest request) {
        String client = request.getHeader("X-ByteBay-Client");
        if (!"web".equals(client) && !"admin".equals(client)) return null;
        return (secure ? "__Host-" : "") + "bytebay-" + client;
    }

    @Override
    public String resolve(HttpServletRequest request) {
        String token = bearer.resolve(request);
        String name = cookieName(request);
        if (token != null || name == null || request.getRequestURI().equals("/api/v1/auth/browser")
                || request.getRequestURI().equals("/api/v1/auth/forgot")
                || request.getRequestURI().equals("/api/v1/auth/reset")
                || request.getRequestURI().equals("/api/v1/auth/register")) return token;
        var cookie = WebUtils.getCookie(request, name);
        return cookie == null ? null : cookie.getValue();
    }

    String requireClient(HttpServletRequest request) {
        String name = cookieName(request);
        if (name == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        return name;
    }

    ResponseCookie cookie(String name, String token) {
        return ResponseCookie.from(name, token).path("/").secure(secure)
            .httpOnly(true).sameSite("Strict").maxAge(token.isEmpty() ? 0 : AuthService.LIFETIME).build();
    }
}
