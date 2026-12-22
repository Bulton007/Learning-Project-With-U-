package com.bytebay.api.auth;

import jakarta.annotation.PreDestroy;
import jakarta.mail.*;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import java.util.Properties;
import java.util.concurrent.*;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
@Profile("!gateway")
class AccountMail {
    private final ThreadPoolExecutor delivery = new ThreadPoolExecutor(2, 2, 0, TimeUnit.SECONDS,
        new ArrayBlockingQueue<>(64), Thread.ofPlatform().daemon().name("account-mail-", 1).factory());
    private final Session smtp;
    private final String from, user, password;

    AccountMail(@Value("${MAIL_HOST:}") String host, @Value("${MAIL_PORT:587}") int port,
                @Value("${MAIL_FROM:}") String from, @Value("${MAIL_USER:}") String user,
                @Value("${MAIL_PASSWORD:}") String password, @Value("${MAIL_LOCAL:false}") boolean local) {
        this.user = user;
        this.password = password;
        this.from = from;
        if (local && (!java.util.Set.of("mailpit", "127.0.0.1", "localhost").contains(host)
                || !user.isEmpty() || !password.isEmpty()))
            throw new IllegalArgumentException("Local mail accepts only a private test inbox without credentials");
        var properties = new Properties();
        properties.setProperty("mail.smtp.host", host);
        properties.setProperty("mail.smtp.port", Integer.toString(port));
        properties.setProperty("mail.smtp.auth", Boolean.toString(!user.isBlank()));
        properties.setProperty("mail.smtp.starttls.enable", Boolean.toString(!local));
        properties.setProperty("mail.smtp.starttls.required", Boolean.toString(!local));
        properties.setProperty("mail.smtp.ssl.checkserveridentity", "true");
        for (String timeout : new String[]{"connectiontimeout","timeout","writetimeout"})
            properties.setProperty("mail.smtp." + timeout, "5000");
        smtp = host.isBlank() || from.isBlank() ? null : Session.getInstance(properties);
    }

    // Queue even an unknown recipient. Do not expose mail server timing or
    // delivery errors to an unauthenticated recovery request.
    void enqueue(Runnable work) {
        if (smtp == null) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        try {
            delivery.execute(() -> {
                try { work.run(); }
                catch (RuntimeException failure) {
                    LoggerFactory.getLogger(AccountMail.class).warn("Account mail delivery failed. Check SMTP and database connectivity.");
                }
            });
        } catch (RejectedExecutionException full) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        }
    }

    void send(String recipient, String purpose, String code) {
        try {
            var mail = new MimeMessage(smtp);
            mail.setFrom(new InternetAddress(from, true));
            var address = new InternetAddress(recipient, true);
            if (address.isGroup() || !recipient.equals(address.getAddress())) throw new MessagingException();
            mail.setRecipient(Message.RecipientType.TO, address);
            String action = purpose.equals("reset") ? "reset your password" : "verify your email";
            mail.setSubject("ByteBay | " + action);
            mail.setText("Use this code to " + action + " in ByteBay.\r\n\r\n" + code +
                "\r\n\r\nIt expires in 10 minutes. Never share it with anyone. " +
                "If you did not request it, ignore this email.", "UTF-8");
            if (user.isBlank()) Transport.send(mail);
            else Transport.send(mail, user, password);
        } catch (MessagingException failure) {
            throw new IllegalStateException("Mail unavailable");
        }
    }

    @PreDestroy
    void close() { delivery.shutdown(); }
}
