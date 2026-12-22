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
    record Account(UUID id, String email, String displayName, boolean verified,
                   boolean fresh, boolean enrolled, boolean elevated) {
        org.springframework.security.oauth2.core.OAuth2AuthenticatedPrincipal principal() {
            var rights = new java.util.ArrayList<org.springframework.security.core.GrantedAuthority>();
            if (verified) rights.add(new org.springframework.security.core.authority.SimpleGrantedAuthority("VERIFIED"));
            if (verified && elevated) rights.add(new org.springframework.security.core.authority.SimpleGrantedAuthority("STAFF_MFA"));
            String sub = id.toString();
            return new org.springframework.security.oauth2.core.DefaultOAuth2AuthenticatedPrincipal(sub, java.util.Map.of(
                "sub", sub, "email", email, "displayName", displayName, "verified", verified, "fresh", fresh,
                "enrolled", enrolled, "elevated", elevated), rights);
        }
    }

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

    boolean issue(UUID id, byte[] digest, int seconds, String encoded) {
        return Integer.valueOf(1).equals(jdbc.queryForObject(
            "EXEC commerce.IssueSession ?, ?, ?, ?", Integer.class, id.toString(), digest, seconds, encoded));
    }

    Optional<Account> resolve(byte[] digest) {
        return jdbc.query("EXEC commerce.ResolveSession ?", (rs, n) ->
            new Account(UUID.fromString(rs.getString("id")), rs.getString("email"),
                rs.getString("display_name"), rs.getBoolean("verified"),
                rs.getBoolean("fresh"), rs.getBoolean("enrolled"), rs.getBoolean("elevated")), digest).stream().findFirst();
    }

    record Seller(UUID id, String name, boolean canManage, boolean canStock, boolean canFulfill) {}

    List<Seller> inventorySellers(String id) {
        return jdbc.query("EXEC commerce.GetInventorySellers ?", (rs, n) ->
            new Seller(UUID.fromString(rs.getString("id")), rs.getString("name"),
                rs.getBoolean("can_manage"), rs.getBoolean("can_stock"), rs.getBoolean("can_fulfill")), id);
    }

    private static org.springframework.jdbc.core.SqlParameterValue binary(byte[] value) {
        return new org.springframework.jdbc.core.SqlParameterValue(java.sql.Types.VARBINARY, value);
    }

    Optional<String> challenge(String email, String purpose, byte[] session, byte[] code) {
        return jdbc.query("EXEC commerce.StartMailChallenge ?,?,?,?", (rs,n) -> rs.getString("recipient"),
            email, purpose, binary(session), code).stream().findFirst();
    }

    boolean complete(String email, String purpose, byte[] session, byte[] code, String password) {
        return Integer.valueOf(1).equals(jdbc.queryForObject("EXEC commerce.FinishMailChallenge ?,?,?,?,?",
            Integer.class, email, purpose, binary(session), code, password));
    }

    record Factor(UUID accountId, byte[] value, boolean enrolling) {}

    Optional<Factor> factor(byte[] session, byte[] pending) {
        return jdbc.query("EXEC commerce.StaffFactor ?,?", (rs,n) -> new Factor(
            UUID.fromString(rs.getString("account_id")), rs.getBytes("factor"), rs.getBoolean("enrolling")),
            session, binary(pending)).stream().findFirst();
    }

    boolean apply(byte[] session, byte[] next, byte[] factor, Long step, byte[] recovery) {
        return Integer.valueOf(1).equals(jdbc.queryForObject("EXEC commerce.ApplyStaffFactor ?,?,?,?,?",
            Integer.class, session, binary(next), binary(factor), step, binary(recovery)));
    }

    void revoke(byte[] digest) {
        jdbc.update("EXEC commerce.RevokeSession ?", digest);
    }
}
