package com.bytebay.api.auth;

import jakarta.servlet.DispatcherType;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Profile;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;

@Configuration(proxyBeanMethods = false)
class SecurityConfig {
    @Bean
    @Profile("!gateway")
    PasswordEncoder passwords() {
        return new Argon2PasswordEncoder(16, 32, 1, 19456, 2);
    }

    @Bean
    @Profile("!identity")
    SecurityFilterChain api(HttpSecurity http, Identity sessions, BrowserSessions browser) throws Exception {
        // Cookies are ignored without a custom request header (see BrowserSessions).
        // Keep CORS disabled. Cross-origin preflights must never be allowed.
        return http.csrf(csrf -> csrf.disable())
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .requestCache(c -> c.disable())
            .logout(l -> l.disable())
            .authorizeHttpRequests(r -> r
                .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                .requestMatchers(HttpMethod.GET, "/api/v1/ready", "/api/v1/catalog", "/api/v1/catalog/*").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/v1/auth/register", "/api/v1/auth/login",
                                 "/api/v1/auth/browser", "/api/v1/auth/forgot", "/api/v1/auth/reset").permitAll()
                .requestMatchers("/api/v1/auth/**").authenticated()
                .requestMatchers("/api/v1/sellers", "/api/v1/sellers/**").hasAuthority("STAFF_MFA")
                .requestMatchers("/api/v1/**").hasAuthority("VERIFIED")
                .anyRequest().denyAll())
            .oauth2ResourceServer(o -> o.bearerTokenResolver(browser).opaqueToken(t -> t.introspector(sessions)))
            .build();
    }
}
