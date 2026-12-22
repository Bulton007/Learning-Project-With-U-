package com.bytebay.api.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.oauth2.server.resource.authentication.BearerTokenAuthentication;
import org.springframework.web.bind.annotation.*;
import static com.bytebay.api.auth.SecurityFlow.Operation.*;

@Profile("!identity")
@RestController
@RequestMapping("/api/v1/auth")
class AccountSecurityController {
    private final Identity identity;
    private final BrowserSessions browser;

    AccountSecurityController(Identity identity, BrowserSessions browser) {
        this.identity = identity;
        this.browser = browser;
    }

    record Email(@NotBlank @jakarta.validation.constraints.Email @Size(max=320) String email) {}
    record Reset(@NotBlank @jakarta.validation.constraints.Email @Size(max=320) String email,
                 @NotNull @Pattern(regexp="[0-9]{8}") String code,
                 @NotBlank @Size(min=15,max=128) String password) {
        public String toString() { return "Reset[redacted]"; }
    }
    record Code(@NotNull @Pattern(regexp="[0-9]{8}") String code) {
        public String toString() { return "Code[redacted]"; }
    }
    record Totp(@NotNull @Pattern(regexp="[0-9]{6}") String code) {
        public String toString() { return "Totp[redacted]"; }
    }
    record Recovery(@NotNull @Pattern(regexp="[A-Fa-f0-9]{32}") String code) {
        public String toString() { return "Recovery[redacted]"; }
    }
    record Setup(String secret) {
        public String toString() { return "Setup[redacted]"; }
    }
    record Confirmation(String accessToken, String recoveryKey) {
        public String toString() { return "Confirmation[redacted]"; }
    }

    @PostMapping("/forgot")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void forgot(@Valid @RequestBody Email data, HttpServletRequest req) {
        identity.security(new SecurityFlow.Command(FORGOT, req.getRemoteAddr(), data.email(), null, null, null));
    }

    @PostMapping("/reset")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void reset(@Valid @RequestBody Reset data, HttpServletRequest req) {
        identity.security(new SecurityFlow.Command(RESET, req.getRemoteAddr(), data.email(), null, data.code(), data.password()));
    }

    private SecurityFlow.Result run(SecurityFlow.Operation action, String code,
                                    BearerTokenAuthentication user, HttpServletRequest req) {
        return identity.security(new SecurityFlow.Command(action, req.getRemoteAddr(), null,
            user.getToken().getTokenValue(), code, null));
    }

    @PostMapping("/email/send")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void send(BearerTokenAuthentication user, HttpServletRequest req) {
        run(SEND, null, user, req);
    }

    @PostMapping("/email/verify")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void verify(@Valid @RequestBody Code data, BearerTokenAuthentication user, HttpServletRequest req) {
        run(VERIFY, data.code(), user, req);
    }

    @PostMapping("/mfa/setup")
    Setup setup(BearerTokenAuthentication user, HttpServletRequest req) {
        return new Setup(run(SETUP, null, user, req).secret());
    }

    @PostMapping("/mfa/confirm")
    ResponseEntity<Confirmation> confirm(@Valid @RequestBody Totp data, BearerTokenAuthentication user, HttpServletRequest req) {
        String cookie = req.getHeader(HttpHeaders.AUTHORIZATION) == null ? browser.requireClient(req) : null;
        var result = run(CONFIRM, data.code(), user, req);
        var response = ResponseEntity.ok();
        if (cookie != null) response.header(HttpHeaders.SET_COOKIE, browser.cookie(cookie, result.token()).toString());
        return response.body(new Confirmation(cookie == null ? result.token() : null, result.recoveryKey()));
    }

    @PostMapping("/mfa/recover")
    ResponseEntity<Void> recover(@Valid @RequestBody Recovery data, BearerTokenAuthentication user, HttpServletRequest req) {
        run(RECOVER, data.code(), user, req);
        var response = ResponseEntity.noContent();
        if (req.getHeader(HttpHeaders.AUTHORIZATION) == null)
            response.header(HttpHeaders.SET_COOKIE, browser.cookie(browser.requireClient(req), "").toString());
        return response.build();
    }
}
