package com.pscp.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

import java.time.Instant;

@Service
public class AuthEmailService {

    private static final Logger log = LoggerFactory.getLogger(AuthEmailService.class);

    private final JavaMailSender mailSender;

    @Value("${vybe.email.from:noreply@vybe.local}")
    private String fromAddress;

    @Value("${vybe.base-url:http://localhost:8080}")
    private String baseUrl;

    @Value("${vybe.email.enabled:false}")
    private boolean emailEnabled;

    @Value("${vybe.support-email:support@vybe.local}")
    private String supportEmail;

    public AuthEmailService(ObjectProvider<JavaMailSender> mailSenderProvider) {
        this.mailSender = mailSenderProvider.getIfAvailable();
    }

    public void sendAccountLockedNotification(String toEmail, Instant lockedAt, String ipAddress, String browserInfo) {
        if (!emailEnabled || mailSender == null) {
            log.info("Email disabled — would send lock notification to: {}", toEmail);
            return;
        }

        try {
            SimpleMailMessage msg = new SimpleMailMessage();
            msg.setFrom(fromAddress);
            msg.setTo(toEmail);
            msg.setSubject("Security Alert: Your Account Has Been Locked");
            msg.setText(buildLockedEmailBody(lockedAt, ipAddress, browserInfo));
            mailSender.send(msg);
            log.info("Account lock notification sent to: {}", toEmail);
        } catch (Exception e) {
            log.error("Failed to send lock notification to {}: {}", toEmail, e.getMessage());
        }
    }

    public boolean sendMeetingInvite(String toEmail, String meetingTitle, String joinPath,
                                     String inviterName, String startTime) {
        if (!emailEnabled || mailSender == null) {
            log.info("Email disabled — would send meeting invite to: {}", toEmail);
            return false;
        }

        try {
            SimpleMailMessage msg = new SimpleMailMessage();
            msg.setFrom(fromAddress);
            msg.setTo(toEmail);
            msg.setSubject("Vybe meeting invitation: " + meetingTitle);
            msg.setText("""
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
                ));
            mailSender.send(msg);
            log.info("Meeting invite sent to: {}", toEmail);
            return true;
        } catch (Exception e) {
            log.error("Failed to send meeting invite to {}: {}", toEmail, e.getMessage());
            return false;
        }
    }

    public boolean sendVybeInvitation(String toEmail, String inviterName, String personalMessage, String inviteToken) {
        if (!emailEnabled || mailSender == null) {
            log.info("Email disabled — would send Vybe invitation to: {} (token={})", toEmail, inviteToken);
            return false;
        }

        try {
            String joinLink = baseUrl + "/signup?invite=" + inviteToken;
            String customNote = (personalMessage != null && !personalMessage.isBlank())
                    ? "\nPersonal message:\n\"" + personalMessage.trim() + "\"\n"
                    : "";
            SimpleMailMessage msg = new SimpleMailMessage();
            msg.setFrom(fromAddress);
            msg.setTo(toEmail);
            msg.setSubject((inviterName != null ? inviterName : "Someone") + " invited you to join Vybe");
            msg.setText("""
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
                ));
            mailSender.send(msg);
            log.info("Vybe invitation sent to: {}", toEmail);
            return true;
        } catch (Exception e) {
            log.error("Failed to send Vybe invitation to {}: {}", toEmail, e.getMessage());
            return false;
        }
    }

    public void sendInvitationAccepted(String toEmail, String acceptedName) {
        if (!emailEnabled || mailSender == null || toEmail == null) {
            return;
        }
        try {
            SimpleMailMessage msg = new SimpleMailMessage();
            msg.setFrom(fromAddress);
            msg.setTo(toEmail);
            msg.setSubject(acceptedName + " joined Vybe from your invitation");
            msg.setText("""
                Good news! %s accepted your invitation and created a Vybe account.

                Open Vybe to start chatting or jump on a call:
                %s

                -- Vybe
                """.formatted(acceptedName, baseUrl));
            mailSender.send(msg);
        } catch (Exception e) {
            log.error("Failed to send invitation accepted email to {}: {}", toEmail, e.getMessage());
        }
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
