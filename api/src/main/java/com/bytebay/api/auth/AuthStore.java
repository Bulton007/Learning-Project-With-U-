package com.bytebay.api.auth;

import org.springframework.context.annotation.Profile;

import java.util.Optional;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Profile("!gateway")
@Repository
class AuthStore {
    record Login(UUID id, String encodedPassword) {
        @Override public String toString() { return "Login[redacted]"; }
    }
    record Account(UUID id, String email, String displayName) {}

    private final JdbcTemplate jdbc;

    AuthStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    void ready() {
        jdbc.queryForObject("SELECT 1", Integer.class);
    }

    boolean allow(byte[] bucket, int maximum) {
        return Integer.valueOf(1).equals(jdbc.queryForObject(
            "EXEC commerce.TakeAuthAttempt ?, ?", Integer.class, bucket, maximum));
    }

    void register(String email, String name, String encoded) {
        jdbc.update("EXEC commerce.RegisterCustomer ?, ?, ?", email, name, encoded);
    }

    Optional<Login> login(String email) {
        return jdbc.query("EXEC commerce.FindLogin ?", (rs, n) ->
            new Login(UUID.fromString(rs.getString("id")), rs.getString("encoded_password")),
            email).stream().findFirst();
    }

    boolean issue(UUID id, byte[] digest, int seconds) {
        return Integer.valueOf(1).equals(jdbc.queryForObject(
            "EXEC commerce.IssueSession ?, ?, ?", Integer.class, id.toString(), digest, seconds));
    }

    Optional<Account> resolve(byte[] digest) {
        return jdbc.query("EXEC commerce.ResolveSession ?", (rs, n) ->
            new Account(UUID.fromString(rs.getString("id")), rs.getString("email"),
                rs.getString("display_name")), digest).stream().findFirst();
    }

    record Seller(UUID id, String name, boolean canManage, boolean canStock, boolean canFulfill) {}

    List<Seller> inventorySellers(String id) {
        return jdbc.query("EXEC commerce.GetInventorySellers ?", (rs, n) ->
            new Seller(UUID.fromString(rs.getString("id")), rs.getString("name"),
                rs.getBoolean("can_manage"), rs.getBoolean("can_stock"), rs.getBoolean("can_fulfill")), id);
    }

    void revoke(byte[] digest) {
        jdbc.update("EXEC commerce.RevokeSession ?", digest);
    }
}
