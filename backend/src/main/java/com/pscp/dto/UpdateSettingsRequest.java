package com.pscp.dto;

public class UpdateSettingsRequest {

    private String theme;
    private String language;
    private String fontSize;
    private String chatDensity;
    private Boolean notificationsEnabled;
    private Boolean soundEnabled;
    private Boolean messagePreview;
    private Boolean callNotifications;
    private Boolean emailNotifications;
    private String profileVisibility;
    private Boolean showOnlineStatus;
    private Boolean showLastSeen;
    private Boolean readReceipts;
    private Boolean typingIndicator;

    public UpdateSettingsRequest() {}

    public String getTheme() { return theme; }
    public void setTheme(String theme) { this.theme = theme; }
    public String getLanguage() { return language; }
    public void setLanguage(String language) { this.language = language; }
    public String getFontSize() { return fontSize; }
    public void setFontSize(String fontSize) { this.fontSize = fontSize; }
    public String getChatDensity() { return chatDensity; }
    public void setChatDensity(String chatDensity) { this.chatDensity = chatDensity; }
    public Boolean getNotificationsEnabled() { return notificationsEnabled; }
    public void setNotificationsEnabled(Boolean notificationsEnabled) { this.notificationsEnabled = notificationsEnabled; }
    public Boolean getSoundEnabled() { return soundEnabled; }
    public void setSoundEnabled(Boolean soundEnabled) { this.soundEnabled = soundEnabled; }
    public Boolean getMessagePreview() { return messagePreview; }
    public void setMessagePreview(Boolean messagePreview) { this.messagePreview = messagePreview; }
    public Boolean getCallNotifications() { return callNotifications; }
    public void setCallNotifications(Boolean callNotifications) { this.callNotifications = callNotifications; }
    public Boolean getEmailNotifications() { return emailNotifications; }
    public void setEmailNotifications(Boolean emailNotifications) { this.emailNotifications = emailNotifications; }
    public String getProfileVisibility() { return profileVisibility; }
    public void setProfileVisibility(String profileVisibility) { this.profileVisibility = profileVisibility; }
    public Boolean getShowOnlineStatus() { return showOnlineStatus; }
    public void setShowOnlineStatus(Boolean showOnlineStatus) { this.showOnlineStatus = showOnlineStatus; }
    public Boolean getShowLastSeen() { return showLastSeen; }
    public void setShowLastSeen(Boolean showLastSeen) { this.showLastSeen = showLastSeen; }
    public Boolean getReadReceipts() { return readReceipts; }
    public void setReadReceipts(Boolean readReceipts) { this.readReceipts = readReceipts; }
    public Boolean getTypingIndicator() { return typingIndicator; }
    public void setTypingIndicator(Boolean typingIndicator) { this.typingIndicator = typingIndicator; }
}
