package com.pscp.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.Size;
import org.hibernate.annotations.UuidGenerator;

import java.util.UUID;

@Entity
@Table(name = "user_settings", indexes = {
    @Index(name = "idx_user_settings_user", columnList = "user_id", unique = true)
})
public class UserSetting {

    @Id
    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "theme", nullable = false)
    private String theme = "dark"; // dark, light, system

    @Column(name = "language", nullable = false)
    private String language = "en";

    @Column(name = "font_size", nullable = false)
    private String fontSize = "medium"; // small, medium, large

    @Column(name = "chat_density", nullable = false)
    private String chatDensity = "comfortable"; // compact, comfortable, spacious

    @Column(name = "notify_messages", nullable = false)
    private boolean notifyMessages = true;

    @Column(name = "notify_mentions", nullable = false)
    private boolean notifyMentions = true;

    @Column(name = "notify_calls", nullable = false)
    private boolean notifyCalls = true;

    @Column(name = "notify_friend_requests", nullable = false)
    private boolean notifyFriendRequests = true;

    @Column(name = "show_online_status", nullable = false)
    private boolean showOnlineStatus = true;

    @Column(name = "show_last_seen", nullable = false)
    private boolean showLastSeen = true;

    @Column(name = "e2ee_verified_only", nullable = false)
    private boolean e2eeVerifiedOnly = false;

    @Size(max = 500)
    @Column(name = "about")
    private String about;

    // Getters and setters
    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }

    public String getTheme() { return theme; }
    public void setTheme(String theme) { this.theme = theme; }

    public String getLanguage() { return language; }
    public void setLanguage(String language) { this.language = language; }

    public String getFontSize() { return fontSize; }
    public void setFontSize(String fontSize) { this.fontSize = fontSize; }

    public String getChatDensity() { return chatDensity; }
    public void setChatDensity(String chatDensity) { this.chatDensity = chatDensity; }

    public boolean isNotifyMessages() { return notifyMessages; }
    public void setNotifyMessages(boolean notifyMessages) { this.notifyMessages = notifyMessages; }

    public boolean isNotifyMentions() { return notifyMentions; }
    public void setNotifyMentions(boolean notifyMentions) { this.notifyMentions = notifyMentions; }

    public boolean isNotifyCalls() { return notifyCalls; }
    public void setNotifyCalls(boolean notifyCalls) { this.notifyCalls = notifyCalls; }

    public boolean isNotifyFriendRequests() { return notifyFriendRequests; }
    public void setNotifyFriendRequests(boolean notifyFriendRequests) { this.notifyFriendRequests = notifyFriendRequests; }

    public boolean isShowOnlineStatus() { return showOnlineStatus; }
    public void setShowOnlineStatus(boolean showOnlineStatus) { this.showOnlineStatus = showOnlineStatus; }

    public boolean isShowLastSeen() { return showLastSeen; }
    public void setShowLastSeen(boolean showLastSeen) { this.showLastSeen = showLastSeen; }

    public boolean isE2eeVerifiedOnly() { return e2eeVerifiedOnly; }
    public void setE2eeVerifiedOnly(boolean e2eeVerifiedOnly) { this.e2eeVerifiedOnly = e2eeVerifiedOnly; }

    public String getAbout() { return about; }
    public void setAbout(String about) { this.about = about; }
}