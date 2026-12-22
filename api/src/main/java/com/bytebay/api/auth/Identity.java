package com.bytebay.api.auth;

import java.util.List;
import org.springframework.security.oauth2.server.resource.introspection.OpaqueTokenIntrospector;

interface Identity extends OpaqueTokenIntrospector {
    void register(String address, String email, String name, String password);
    String login(String address, String email, String password);
    List<AuthStore.Seller> inventorySellers(String accountId);
    SecurityFlow.Result security(SecurityFlow.Command request);
    void logout(String token);
}
