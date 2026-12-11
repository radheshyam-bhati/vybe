package com.pscp.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;

import com.fasterxml.jackson.databind.ObjectMapper;

@Service
public class AuthEmailService {

    private static final Logger log = LoggerFactory.getLogger(AuthEmailService.class);

    private final JavaMailSender mailSender;
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .build();
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Value("${vybe.email.from:noreply@vybe.local}")
    private String fromAddress;

    @Value("${vybe.base-url:http://localhost:8080}")
    private String baseUrl;

    @Value("${vybe.email.enabled:false}")
    private boolean emailEnabled;

    @Value("${vybe.email.resend-api-key:}")
    private String resendApiKey;

    @Value("${vybe.support-email:support@vybe.local}")
    private String supportEmail;

    public AuthEmailService(ObjectProvider<JavaMailSender> mailSenderProvider) {
        this.mailSender = mailSenderProvider.getIfAvailable();
    }

    private boolean deliverEmail(String toEmail, String subject, String body) {
        if (resendApiKey != null && !resendApiKey.isBlank()) {
            try {
                String payload = objectMapper.writeValueAsString(Map.of(
                        "from", fromAddress,
                        "to", new String[]{toEmail},
                        "subject", subject,
                        "text", body
                ));
                HttpRequest req = HttpRequest.newBuilder()
                        .uri(URI.create("https://api.resend.com/emails"))
                        .timeout(Duration.ofSeconds(10))
                        .header("Authorization", "Bearer " + resendApiKey.trim())
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(payload))
                        .build();
                HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
                if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                    log.info("Email sent via Resend to: {}", toEmail);
                    return true;
                }
                log.error("Resend API error ({}) sending to {}: {}", resp.statusCode(), toEmail, resp.body());
                return false;
            } catch (Exception e) {
                log.error("Failed to send email via Resend to {}: {}", toEmail, e.getMessage());
                return false;
            }
        }

        if (!emailEnabled || mailSender == null) {
            log.info("Email disabled — would send '{}' to: {}", subject, toEmail);
            return false;
        }

        try {
            SimpleMailMessage msg = new SimpleMailMessage();
            msg.setFrom(fromAddress);
            msg.setTo(toEmail);
            msg.setSubject(subject);
            msg.setText(body);
            mailSender.send(msg);
            log.info("Email sent via SMTP to: {}", toEmail);
            return true;
        } catch (Exception e) {
            log.error("Failed to send email via SMTP to {}: {}", toEmail, e.getMessage());
            return false;
        }
    }

    public void sendAccountLockedNotification(String toEmail, Instant lockedAt, String ipAddress, String browserInfo) {
        deliverEmail(
                toEmail,
                "Security Alert: Your Account Has Been Locked",
                buildLockedEmailBody(lockedAt, ipAddress, browserInfo)
        );
    }

    public boolean sendMeetingInvite(String toEmail, String meetingTitle, String joinPath,
                                     String inviterName, String startTime) {
        return deliverEmail(
                toEmail,
                "Vybe meeting invitation: " + meetingTitle,
                """
                %s invited you to a Vybe meeting.

                Meeting: %s
                Starts: %s

                Join link: %s%s

                -- Vybe
                """.formatted(
                        inviterName != null ? inviterName : "A Vybe user",
                        meetingTitle,
                        startTime != null ? startTime : "as scheduled",
                        baseUrl,
                        joinPath != null ? joinPath : ""
                )
        );
    }

    public boolean sendVybeInvitation(String toEmail, String inviterName, String personalMessage, String inviteToken) {
        String joinLink = baseUrl + "/signup?invite=" + inviteToken;
        String customNote = (personalMessage != null && !personalMessage.isBlank())
                ? "\nPersonal message:\n\"" + personalMessage.trim() + "\"\n"
                : "";
        return deliverEmail(
                toEmail,
                (inviterName != null ? inviterName : "Someone") + " invited you to join Vybe",
                """
                %s invited you to connect on Vybe — encrypted messaging, voice, 4K video calls, and meetings.
                %s
                Accept your invitation and create your account:
                %s

                This invitation link is single-use and expires in 7 days.

                -- Vybe
                """.formatted(
                        inviterName != null ? inviterName : "A Vybe user",
                        customNote,
                        joinLink
                )
        );
    }

    public void sendInvitationAccepted(String toEmail, String acceptedName) {
        if (toEmail == null) return;
        deliverEmail(
                toEmail,
                acceptedName + " joined Vybe from your invitation",
                """
                Good news! %s accepted your invitation and created a Vybe account.

                Open Vybe to start chatting or jump on a call:
                %s

                -- Vybe
                """.formatted(acceptedName, baseUrl)
        );
    }

    private String buildLockedEmailBody(Instant lockedAt, String ipAddress, String browserInfo) {
        return """
            Your account has been temporarily locked due to multiple failed login attempts.

            Locked at: %s
            IP address: %s
            Browser: %s

            Your account will be automatically unlocked in %d minutes.

            If you did not attempt to log in, please reset your password immediately:
            %s/reset-password

            For help, contact support: %s

            -- Vybe Security Team
            """.formatted(
                lockedAt != null ? lockedAt.toString() : "unknown",
                ipAddress != null ? ipAddress : "unknown",
                browserInfo != null ? browserInfo : "unknown",
                15,
                baseUrl,
                supportEmail
            );
    }
}
