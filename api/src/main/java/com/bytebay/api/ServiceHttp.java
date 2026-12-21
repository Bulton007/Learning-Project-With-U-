package com.bytebay.api;

import java.net.http.HttpClient;
import java.time.Duration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

// Only operator-provided origins and fixed internal paths are used by callers.
public final class ServiceHttp {
    private ServiceHttp() {}

    public static String secret(String value) {
        if (value == null || !value.matches("[A-Za-z0-9_-]{43,128}")) {
            throw new IllegalArgumentException("Missing or invalid internal service credential");
        }
        return value;
    }

    public static RestClient client(String origin, String key) {
        secret(key);
        var http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2))
            .followRedirects(HttpClient.Redirect.NEVER).build();
        var requests = new JdkClientHttpRequestFactory(http);
        requests.setReadTimeout(Duration.ofSeconds(6));
        return RestClient.builder().requestFactory(requests).baseUrl(origin)
            .defaultHeaders(headers -> headers.setBearerAuth(key)).build();
    }
}
