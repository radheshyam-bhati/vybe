package com.pscp.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "user_settings")
public class UserSetting {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    // Never serialize the lazy user proxy back to the client — Jackson would
    // choke on the Hibernate ByteBuddyInterceptor and return a 500. The
    // settings belong to the authenticated user, so their data is redundant.
    @JsonIgnore
    private User user;

    @Column(nullable = false, length = 20)
    private String theme = "dark";

    @Column(nullable = false, length = 20)
    private String language = "en";

    @Column(length = 20)
    private String fontSize = "medium";

    @Column(length = 20)
    private String chatDensity = "comfortable";

    @Column(nullable = false)
    private boolean notificationsEnabled = true;

    @Column(nullable = false)
    private boolean soundEnabled = true;

    @Column(nullable = false)
    private boolean messagePreview = true;

    @Column(nullable = false)
    private boolean callNotifications = true;

    @Column(nullable = false)
    private boolean emailNotifications = true;

    @Column(nullable = false, length = 20)
    private String profileVisibility = "everyone";

    @Column(nullable = false)
    private boolean showOnlineStatus = true;

    @Column(nullable = false)
    private boolean showLastSeen = true;

    @Column(nullable = false)
    private boolean readReceipts = true;

    @Column(nullable = false)
    private boolean typingIndicator = true;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private Instant updatedAt;

    @PrePersist
    protected void onCreate() {
        createdAt = Instant.now();
        updatedAt = Instant.now();
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public User getUser() { return user; }
    public void setUser(User user) { this.user = user; }
    public String getTheme() { return theme; }
    public void setTheme(String theme) { this.theme = theme; }
    public String getLanguage() { return language; }
    public void setLanguage(String language) { this.language = language; }
    public String getFontSize() { return fontSize; }
    public void setFontSize(String fontSize) { this.fontSize = fontSize; }
    public String getChatDensity() { return chatDensity; }
    public void setChatDensity(String chatDensity) { this.chatDensity = chatDensity; }
    public boolean isNotificationsEnabled() { return notificationsEnabled; }
    public void setNotificationsEnabled(boolean notificationsEnabled) { this.notificationsEnabled = notificationsEnabled; }
    public boolean isSoundEnabled() { return soundEnabled; }
    public void setSoundEnabled(boolean soundEnabled) { this.soundEnabled = soundEnabled; }
    public boolean isMessagePreview() { return messagePreview; }
    public void setMessagePreview(boolean messagePreview) { this.messagePreview = messagePreview; }
    public boolean isCallNotifications() { return callNotifications; }
    public void setCallNotifications(boolean callNotifications) { this.callNotifications = callNotifications; }
    public boolean isEmailNotifications() { return emailNotifications; }
    public void setEmailNotifications(boolean emailNotifications) { this.emailNotifications = emailNotifications; }
    public String getProfileVisibility() { return profileVisibility; }
    public void setProfileVisibility(String profileVisibility) { this.profileVisibility = profileVisibility; }
    public boolean isShowOnlineStatus() { return showOnlineStatus; }
    public void setShowOnlineStatus(boolean showOnlineStatus) { this.showOnlineStatus = showOnlineStatus; }
    public boolean isShowLastSeen() { return showLastSeen; }
    public void setShowLastSeen(boolean showLastSeen) { this.showLastSeen = showLastSeen; }
    public boolean isReadReceipts() { return readReceipts; }
    public void setReadReceipts(boolean readReceipts) { this.readReceipts = readReceipts; }
    public boolean isTypingIndicator() { return typingIndicator; }
    public void setTypingIndicator(boolean typingIndicator) { this.typingIndicator = typingIndicator; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
