package com.bytebay.api.auth;

import com.eatthepath.otp.TimeBasedOneTimePasswordGenerator;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.Instant;
import java.util.*;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.bouncycastle.util.encoders.Base32;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
@Profile("!gateway")
class SecurityFlow {
    enum Operation { FORGOT, RESET, SEND, VERIFY, SETUP, CONFIRM, RECOVER }
    record Command(Operation operation, String address, String email, String token, String code, String password) {
        public String toString() { return "Command[redacted]"; }
    }
    record Result(String secret, String token, String recoveryKey) {
        public String toString() { return "Result[redacted]"; }
    }
    private static final Result DONE = new Result(null, null, null);
    private final SecureRandom random = new SecureRandom();
    private final AuthStore store;
    private final AccountMail mail;
    private final PasswordEncoder encoder;
    private final SecretKeySpec macKey, encryptionKey;

    SecurityFlow(AuthStore store, AccountMail mail, PasswordEncoder encoder, @Value("${AUTH_DATA_KEY}") String key) {
        if (!key.matches("[a-fA-F0-9]{64}")) throw new IllegalArgumentException("Expected 32-byte hex AUTH_DATA_KEY");
        this.store = store;
        this.mail = mail;
        this.encoder = encoder;
        macKey = new SecretKeySpec(HexFormat.of().parseHex(key), "HmacSHA256");
        encryptionKey = new SecretKeySpec(tag("bytebay:authenticator:v1"), "AES");
    }

    private byte[] bytes(int length) {
        byte[] value = new byte[length];
        random.nextBytes(value);
        return value;
    }

    private byte[] tag(String value) {
        try {
            var mac = Mac.getInstance("HmacSHA256");
            mac.init(macKey);
            return mac.doFinal(value.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException failure) { throw unavailable(); }
    }

    private byte[] crypt(UUID id, byte[] input, boolean encrypt) {
        try {
            byte[] nonce = encrypt ? bytes(12) : Arrays.copyOf(input, 12);
            var cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(encrypt ? Cipher.ENCRYPT_MODE : Cipher.DECRYPT_MODE, encryptionKey, new GCMParameterSpec(128, nonce));
            cipher.updateAAD(id.toString().getBytes(StandardCharsets.US_ASCII));
            if (!encrypt) return cipher.doFinal(input, 12, input.length - 12);
            byte[] sealed = cipher.doFinal(input);
            return ByteBuffer.allocate(12 + sealed.length).put(nonce).put(sealed).array();
        } catch (GeneralSecurityException failure) { throw unavailable(); }
    }

    private static ResponseStatusException unavailable() { return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE); }
    private static ResponseStatusException invalid() { return new ResponseStatusException(HttpStatus.BAD_REQUEST); }

    private void limit(String bucket, int maximum) {
        if (!store.allow(AuthService.digest(bucket), maximum)) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
    }

    Result run(Command input) {
        limit("security-ip:" + input.address(), 60);
        boolean reset = input.operation() == Operation.FORGOT || input.operation() == Operation.RESET;
        byte[] session = reset ? null : AuthService.digest(input.token());
        var account = reset ? null : store.resolve(session).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        String email = (reset ? input.email() : account.email()).strip().toLowerCase(Locale.ROOT);
        if (email.length() > 320) throw invalid();
        String purpose = reset ? "reset" : "verify";
        boolean sending = input.operation() == Operation.FORGOT || input.operation() == Operation.SEND;
        limit("account:" + input.operation() + ":" + email, sending ? 1 : 5);
        switch (input.operation()) {
            case FORGOT, SEND -> {
                String code = String.format(Locale.ROOT, "%08d", random.nextInt(100_000_000));
                byte[] proof = tag(purpose + ":" + email + ":" + code);
                mail.enqueue(() -> store.challenge(email, purpose, session, proof)
                    .ifPresent(recipient -> mail.send(recipient, purpose, code)));
                return DONE;
            }
            case RESET, VERIFY -> {
                byte[] proof = tag(purpose + ":" + email + ":" + input.code());
                String password = reset ? encoder.encode(input.password()) : null;
                if (!store.complete(email, purpose, session, proof, password)) throw invalid();
                return DONE;
            }
            case SETUP -> {
                byte[] secret = bytes(20);
                byte[] pending = crypt(account.id(), secret, true);
                store.factor(session, pending).orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN));
                return new Result(Base32.toBase32String(secret), null, null);
            }
            case CONFIRM -> {
                var factor = store.factor(session, null).orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN));
                long step = match(crypt(factor.accountId(), factor.value(), false), input.code(), Instant.now());
                String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes(32));
                String recovery = factor.enrolling() ? HexFormat.of().formatHex(bytes(16)) : null;
                if (!store.apply(session, AuthService.digest(token), factor.value(), step,
                    recovery == null ? null : tag("recovery:" + recovery))) throw invalid();
                return new Result(null, token, recovery);
            }
            case RECOVER -> {
                if (!store.apply(session, null, null, null, tag("recovery:" + input.code().toLowerCase(Locale.ROOT))))
                    throw invalid();
                return DONE;
            }
            default -> throw invalid();
        }
    }

    static long match(byte[] seed, String code, Instant now) {
        var totp = new TimeBasedOneTimePasswordGenerator();
        var key = new SecretKeySpec(seed, totp.getAlgorithm());
        for (int offset : new int[]{0, -30, 30}) {
            var time = now.plusSeconds(offset);
            try {
                String expected = totp.generateOneTimePasswordString(key, time, Locale.ROOT);
                if (MessageDigest.isEqual(expected.getBytes(StandardCharsets.US_ASCII), code.getBytes(StandardCharsets.US_ASCII)))
                    return time.getEpochSecond() / 30;
            } catch (InvalidKeyException failure) { throw unavailable(); }
        }
        throw invalid();
    }
}
